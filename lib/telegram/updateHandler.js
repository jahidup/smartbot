// Update pipeline: validate → dedupe/claim → route → complete/fail.
const { getCollections, ensureIndexes } = require('../db/mongo');
const { validateUpdate, isPrivateChat, redactSecrets } = require('../security');
const { UpdateRepository } = require('../repositories/updateRepository');
const { UserRepository } = require('../repositories/userRepository');
const telegram = require('../telegram/client');

/**
 * Process one Telegram update end to end.
 * Returns { ok, duplicate } — always resolves; errors are recorded, never thrown
 * to the caller before the durable state is written (Telegram gets a 200 so it
 * stops retrying; failed updates can be re-claimed on the next delivery).
 */
async function processUpdate(update) {
  const valid = validateUpdate(update);
  if (!valid) return { ok: false, reason: 'invalid_payload' };

  const collections = await getCollections();
  await ensureIndexes(); // unique updateId index powers dedup
  const updates = new UpdateRepository(collections.processedUpdates);

  const claim = await updates.claimUpdate(valid.updateId);
  if (!claim.claimed) return { ok: true, duplicate: true };

  try {
    await route(collections, valid);
    await updates.markCompleted(valid.updateId);
    return { ok: true, duplicate: false };
  } catch (err) {
    const safeMsg = redactSecrets(err?.message || 'unknown');
    console.error(`[update:${valid.updateId}] failed:`, safeMsg);
    await updates.markFailed(valid.updateId, safeMsg).catch(() => {});
    return { ok: false, reason: safeMsg };
  }
}

async function route(collections, update) {
  // Recover stale processing updates occasionally (cheap, indexed).
  const updates = new UpdateRepository(collections.processedUpdates);
  await updates.recoverStale().catch(() => {});

  const message = update.message;
  const callbackQuery = update.callback_query;

  if (callbackQuery) {
    const ctx = { callbackQuery };
    const { handleCallbackQuery } = require('../commands');
    await handleCallbackQuery(collections, ctx);
    return;
  }

  if (!message || !message.chat) return; // nothing to do

  if (!isPrivateChat(message.chat)) {
    // Private-chat policy: silently ignore group/channel traffic.
    return;
  }

  // Register/touch the user
  const users = new UserRepository(collections.users);
  const from = message.from || {};
  const user = await users.ensureUser({
    telegramId: from.id,
    username: from.username,
    firstName: from.first_name,
    lastName: from.last_name,
  });
  if (user.status === 'blocked') {
    return; // ignore blocked users
  }
  await users.touch(user.telegramId);

  const ctx = { chatId: message.chat.id, user, message };

  // Unsupported media first: graceful message
  if (message.photo || message.voice || message.audio || message.video || message.document || message.sticker) {
    const what = message.photo ? 'photos' : message.voice || message.audio ? 'voice/audio' : message.video ? 'videos' : 'files/stickers';
    await telegram.sendMessage(
      ctx.chatId,
      `🙏 Sorry, main abhi sirf <b>text messages</b> samajh sakta hoon. ${what} support aa sakta hai future mein. Please type your message! 💬`
    );
    return;
  }

  const text = message.text || message.caption || '';
  if (!text) return;

  if (text.startsWith('/')) {
    const [rawCmd, ...args] = text.slice(1).split(/\s+/);
    const command = rawCmd.split('@')[0].toLowerCase(); // strip @botname
    const { handleCommand } = require('../commands');
    await handleCommand(collections, ctx, command, args);
    return;
  }

  const { handleTextMessage } = require('../commands');
  await handleTextMessage(collections, ctx, text);
}

module.exports = { processUpdate };
