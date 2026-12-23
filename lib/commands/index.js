// Command + message handlers for the Telegram bot.
const { config, isAllowedModel, defaultModel } = require('../config');
const telegram = require('../telegram/client');
const { escapeHtml, truncate } = require('../telegram/format');
const { isAdminTelegramId } = require('../security');
const { generateCompletion, estimateCostUsd, AIError } = require('../ai/openrouter');
const { todayUTC } = require('../repositories/usageRepository');

function modelKeyboard(currentModel) {
  return {
    inline_keyboard: [
      ...config.openrouter.allowlist.map((m) => [
        {
          text: `${m.id === currentModel ? '✅ ' : ''}${m.label}`,
          callback_data: `model:${m.id}`,
        },
      ]),
    ],
  };
}

function mainKeyboard() {
  return {
    keyboard: [[{ text: '🆕 New Chat' }, { text: '❓ Help' }]],
    resize_keyboard: true,
  };
}

/** Ensure the user has an active chat; create one if missing. */
async function ensureChat(collections, user) {
  const chats = new (require('../repositories/chatRepository').ChatRepository)(collections.chats);
  if (user.currentChatId) {
    const chat = await chats.getOwnedChat(user.telegramId, user.currentChatId);
    if (chat) return chat;
  }
  const chat = await chats.createChat(user.telegramId);
  await collections.users.updateOne(
    { telegramId: user.telegramId },
    { $set: { currentChatId: chat._id.toString() } }
  );
  return chat;
}

const welcomeText = (user, quotaInfo) => {
  const modelLabel = config.openrouter.allowlist.find((m) => m.id === (user.selectedModel || defaultModel()))?.label || user.selectedModel;
  const quota = quotaInfo ? `\n📊 Aapki daily quota: <b>${quotaInfo.used}/${quotaInfo.limit}</b> messages` : '';
  return (
    `👋 Welcome to <b>Jahid AI</b>!\n\n` +
    `Main aapka personal AI assistant hoon. Hindi, Hinglish aur English - jis bhasha mein aap likhein, main usi mein jawab dunga.\n\n` +
    `🤖 Current model: <b>${escapeHtml(modelLabel)}</b>${quota}\n\n` +
    `<b>Commands:</b>\n` +
    `/newchat - Start a fresh conversation\n` +
    `/model - Choose AI model\n` +
    `/usage - Check your daily quota\n` +
    `/history - Your recent chats\n` +
    `/reset - Clear current chat\n` +
    `/deleteaccount - Delete all your data\n` +
    `/help - Full help\n\n` +
    `Just type a message to start chatting! ✨`
  );
};

const helpText = () =>
  `<b>Jahid AI — Help</b>\n\n` +
  `Just send me any message and I'll reply. I remember our conversation within a chat.\n\n` +
  `<b>Commands</b>\n` +
  `/start - Welcome message + quota\n` +
  `/newchat - New fresh conversation\n` +
  `/reset - Clear the current chat history\n` +
  `/model - Pick an AI model (inline buttons)\n` +
  `/usage - Today's quota usage\n` +
  `/history - List your recent chats\n` +
  `/deleteaccount - Permanently delete your account &amp; data\n` +
  `/admin - Admin info\n` +
  `/broadcast - Admins only\n\n` +
  `<b>Notes</b>\n` +
  `• Daily limit applies (resets at midnight UTC)\n` +
  `• Supported: text messages, Hindi/Hinglish/English\n` +
  `• Photos/voice are not supported yet — text only for now`;

async function handleCommand(collections, ctx, command, args) {
  const { user } = ctx;
  const users = collections.users;

  switch (command) {
    case 'start': {
      const UsageRepo = require('../repositories/usageRepository').UsageRepository;
      const usageRepo = new UsageRepo(collections.usage);
      const today = await usageRepo.getToday(user.telegramId);
      const limit = config.limits.dailyMessageLimit;
      const used = today?.count || 0;
      await telegram.sendMessage(ctx.chatId, welcomeText(user, { used, limit }), {
        reply_markup: mainKeyboard(),
      });
      return;
    }

    case 'help': {
      await telegram.sendMessage(ctx.chatId, helpText(), { reply_markup: mainKeyboard() });
      return;
    }

    case 'newchat': {
      const chat = await ensureChat(collections, { ...user, currentChatId: null });
      await collections.users.updateOne(
        { telegramId: user.telegramId },
        { $set: { currentChatId: chat._id.toString() } }
      );
      await telegram.sendMessage(
        ctx.chatId,
        '🆕 <b>New chat started!</b>\n\nFresh conversation — main pichli baat bhool gaya. Ask me anything! ✨',
        { reply_markup: mainKeyboard() }
      );
      return;
    }

    case 'reset': {
      const { ChatRepository, MessageRepository } = require('../repositories/chatRepository');
      const chats = new ChatRepository(collections.chats);
      const msgs = new MessageRepository(collections.messages);
      const chat = await chats.getOwnedChat(user.telegramId, user.currentChatId);
      if (!chat) {
        await telegram.sendMessage(ctx.chatId, 'No active chat to reset. Use /newchat to start one.');
        return;
      }
      await msgs.clearChat(chat._id); // ownership already verified by getOwnedChat
      await chats.resetChat(user.telegramId, chat._id.toString());
      await telegram.sendMessage(ctx.chatId, '♻️ Current chat history cleared. We start fresh!');
      return;
    }

    case 'model': {
      await telegram.sendMessage(
        ctx.chatId,
        `🤖 <b>Choose your AI model</b>\n\nCurrent: <b>${escapeHtml(
          config.openrouter.allowlist.find((m) => m.id === user.selectedModel)?.label || user.selectedModel
        )}</b>\n\nTap a model below to switch:`,
        { reply_markup: modelKeyboard(user.selectedModel) }
      );
      return;
    }

    case 'usage': {
      const UsageRepo = require('../repositories/usageRepository').UsageRepository;
      const usageRepo = new UsageRepo(collections.usage);
      const today = await usageRepo.getToday(user.telegramId);
      const used = today?.count || 0;
      const limit = config.limits.dailyMessageLimit;
      const modelLabel = config.openrouter.allowlist.find((m) => m.id === user.selectedModel)?.label || user.selectedModel;
      await telegram.sendMessage(
        ctx.chatId,
        `📊 <b>Usage (today, UTC)</b>\n\n` +
          `Messages used: <b>${used}/${limit}</b>\n` +
          `Remaining: <b>${Math.max(0, limit - used)}</b>\n` +
          `Model: <b>${escapeHtml(modelLabel)}</b>\n\n` +
          `Quota resets at 00:00 UTC.`,
        { reply_markup: mainKeyboard() }
      );
      return;
    }

    case 'history': {
      const { ChatRepository } = require('../repositories/chatRepository');
      const chats = new ChatRepository(collections.chats);
      const list = await chats.listForOwner(user.telegramId, 10);
      if (!list.length) {
        await telegram.sendMessage(ctx.chatId, 'No chats yet. Send me a message to begin! 💬');
        return;
      }
      const lines = list.map(
        (c, i) =>
          `${i + 1}. ${c._id.toString() === user.currentChatId ? '🔹 ' : ''}${escapeHtml(
            c.title || 'Chat'
          )} — ${c.updatedAt.toISOString().slice(0, 10)} (${c.messageCount || 0} msgs)`
      );
      await telegram.sendMessage(
        ctx.chatId,
        `<b>Your recent chats</b> (latest first):\n\n${lines.join('\n')}\n\nUse /newchat to start another.`,
        { reply_markup: mainKeyboard() }
      );
      return;
    }

    case 'deleteaccount': {
      const keyboard = {
        inline_keyboard: [
          [
            { text: '🗑 Yes, delete everything', callback_data: 'deleteaccount:confirm' },
            { text: '❌ Cancel', callback_data: 'deleteaccount:cancel' },
          ],
        ],
      };
      await telegram.sendMessage(
        ctx.chatId,
        '⚠️ <b>Delete your account?</b>\n\nThis permanently deletes:\n• Your profile\n• All chats &amp; messages\n• Usage history\n\nThis cannot be undone. Continue?',
        { reply_markup: keyboard }
      );
      return;
    }

    case 'admin': {
      if (!isAdminTelegramId(user.telegramId)) {
        await telegram.sendMessage(ctx.chatId, '⛔ This command is for admins only.');
        return;
      }
      const appUrl = config.appUrl || '(not configured)';
      await telegram.sendMessage(
        ctx.chatId,
        `🛡 <b>Admin Panel</b>\n\nDashboard: <code>${escapeHtml(appUrl)}</code>\n\nLog in with your Telegram ID <code>${escapeHtml(user.telegramId)}</code> to get a one-time login code, then enter it on the dashboard.`,
        { reply_markup: mainKeyboard() }
      );
      return;
    }

    case 'broadcast': {
      if (!isAdminTelegramId(user.telegramId)) {
        await telegram.sendMessage(ctx.chatId, '⛔ This command is for admins only.');
        return;
      }
      const appUrl = config.appUrl || '(APP_URL not set)';
      await telegram.sendMessage(
        ctx.chatId,
        `📢 <b>Broadcast</b>\n\nBroadcasts are sent from the admin dashboard so you get preview, confirmation and delivery stats:\n<code>${escapeHtml(appUrl)}</code>\n\nUsage: Admin → Broadcast → compose → preview → confirm send.`,
        { reply_markup: mainKeyboard() }
      );
      return;
    }

    default:
      await telegram.sendMessage(
        ctx.chatId,
        `Unknown command /${escapeHtml(command)}. Try /help to see what I can do. 🙂`
      );
  }
}

async function handleCallbackQuery(collections, ctx) {
  const { callbackQuery } = ctx;
  const data = callbackQuery.data || '';
  const chatId = callbackQuery.message?.chat?.id;
  const fromId = String(callbackQuery.from?.id);
  try {
    if (data.startsWith('model:')) {
      const modelId = data.slice('model:'.length);
      if (!isAllowedModel(modelId)) {
        await telegram.answerCallbackQuery(callbackQuery.id, 'That model is not available.');
        return;
      }
      await collections.users.updateOne(
        { telegramId: fromId },
        { $set: { selectedModel: modelId } }
      );
      const label = config.openrouter.allowlist.find((m) => m.id === modelId)?.label || modelId;
      await telegram.answerCallbackQuery(callbackQuery.id, `Switched to ${label}`);
      await telegram.sendMessage(
        chatId,
        `✅ Model switched to <b>${escapeHtml(label)}</b>. New messages will use it.`,
        { reply_markup: modelKeyboard(modelId) }
      );
      return;
    }

    if (data === 'deleteaccount:confirm') {
      const { UserRepository } = require('../repositories/userRepository');
      const users = new UserRepository(collections.users);
      await users.deleteAccount(collections, fromId);
      const { AdminLogRepository } = require('../repositories/adminRepository');
      await new AdminLogRepository(collections.adminLogs).log({
        adminId: 'system',
        action: 'account_deleted_by_user',
        target: fromId,
      });
      await telegram.answerCallbackQuery(callbackQuery.id, 'Account deleted');
      await telegram.sendMessage(
        chatId,
        '🗑 Your account and all data have been deleted. Send /start any time to begin again. All the best! 👋'
      );
      return;
    }

    if (data === 'deleteaccount:cancel') {
      await telegram.answerCallbackQuery(callbackQuery.id, 'Cancelled');
      await telegram.sendMessage(chatId, '✅ Deletion cancelled. Kuch nahi hua — you are safe!');
      return;
    }

    await telegram.answerCallbackQuery(callbackQuery.id);
  } catch (err) {
    try {
      await telegram.answerCallbackQuery(callbackQuery.id, 'Something went wrong.');
    } catch (_) {
      /* answerCallbackQuery best-effort */
    }
    throw err;
  }
}

/** Handle a plain text message: quota → rate limit → AI → persist + reply. */
async function handleTextMessage(collections, ctx, rawText) {
  const { user } = ctx;
  const { ChatRepository, MessageRepository } = require('../repositories/chatRepository');
  const { UsageRepository } = require('../repositories/usageRepository');
  const { sanitizeUserInput, checkRateLimit } = require('../security');

  const chats = new ChatRepository(collections.chats);
  const msgs = new MessageRepository(collections.messages);
  const usageRepo = new UsageRepository(collections.usage);

  const { text, truncated, originalLength } = sanitizeUserInput(rawText);
  if (!text) {
    await telegram.sendMessage(ctx.chatId, 'Please send a text message. 🙂');
    return;
  }
  if (truncated) {
    await telegram.sendMessage(
      ctx.chatId,
      `⚠️ Your message was too long (${originalLength} chars) and was truncated to ${config.limits.maxInputLength}.`
    );
  }

  // Keyboard button shortcuts
  const lower = text.toLowerCase();
  if (lower === '🆕 new chat' || lower === 'new chat') return handleCommand(collections, ctx, 'newchat');
  if (lower === '❓ help' || lower === 'help') return handleCommand(collections, ctx, 'help');

  await telegram.sendChatAction(ctx.chatId, 'typing');

  // Rate limit (per minute)
  const rl = await checkRateLimit(usageRepo, user.telegramId);
  if (!rl.allowed) {
    await usageRepo.usage.updateOne(
      { ownerId: user.telegramId, day: `rl:${new Date().toISOString().slice(0, 16)}` },
      { $inc: { count: -1 } }
    );
    await telegram.sendMessage(ctx.chatId, '⏳ Slow down a bit — you are sending messages too fast. Try again in a minute.');
    return;
  }

  // Daily quota (atomic)
  const quota = await usageRepo.consumeQuota(user.telegramId);
  if (!quota.allowed) {
    await usageRepo.refundQuota(user.telegramId);
    await telegram.sendMessage(
      ctx.chatId,
      `🚫 <b>Daily limit reached</b> (${quota.limit} messages/day).\n\nYour quota resets at 00:00 UTC. Kal phir milte hain! 😊`
    );
    return;
  }

  // Ensure chat
  const chat = await ensureChat(collections, user);

  // Load bounded history
  const history = await msgs.getHistory(chat._id, config.limits.maxHistoryMessages);
  const model = isAllowedModel(user.selectedModel) ? user.selectedModel : defaultModel();

  const aiMessages = [
    { role: 'system', content: config.systemPrompt },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: text },
  ];

  let result;
  try {
    result = await generateCompletion({ model, messages: aiMessages });
  } catch (err) {
    await usageRepo.refundQuota(user.telegramId);
    await usageRepo.recordUsage({
      ownerId: user.telegramId, model, promptTokens: 0, completionTokens: 0,
      costUsd: 0, latencyMs: 0, error: true,
    });
    const userMsg = err instanceof AIError ? err.message : 'AI request failed. Please try again.';
    await telegram.sendMessage(ctx.chatId, `😕 ${escapeHtml(userMsg)}`);
    throw err; // let the webhook handler mark the update failed for retry analytics
  }

  // Persist user + assistant messages only after successful generation.
  await msgs.addMessage({ chatId: chat._id, ownerId: user.telegramId, role: 'user', content: text, model, status: 'ok' });
  await msgs.addMessage({
    chatId: chat._id,
    ownerId: user.telegramId,
    role: 'assistant',
    content: result.content,
    model: result.model,
    status: 'ok',
    usage: { promptTokens: result.usage.promptTokens, completionTokens: result.usage.completionTokens },
  });
  await chats.touch(chat._id);
  if ((chat.title || 'New chat') === 'New chat') {
    await collections.chats.updateOne(
      { _id: chat._id },
      { $set: { title: text.slice(0, 60) } }
    );
  }

  // Record usage analytics (not counted again for quota)
  const costUsd = estimateCostUsd(result.model, result.usage.promptTokens, result.usage.completionTokens);
  await usageRepo.recordUsage({
    ownerId: user.telegramId,
    model: result.model,
    promptTokens: result.usage.promptTokens,
    completionTokens: result.usage.completionTokens,
    costUsd,
    latencyMs: 0,
  });

  // sendMessage splits >4096-char replies into multiple safe chunks.
  await telegram.sendMessage(ctx.chatId, result.content, { reply_markup: mainKeyboard() });
}

module.exports = {
  handleCommand,
  handleCallbackQuery,
  handleTextMessage,
  modelKeyboard,
  mainKeyboard,
  welcomeText,
  helpText,
  ensureChat,
};
