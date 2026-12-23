// Security helpers: webhook secret check, admin auth, input validation, redaction.
const crypto = require('crypto');
const { config } = require('../config');

/** Constant-time comparison of the Telegram webhook secret. */
function verifyWebhookSecret(received) {
  const expected = config.telegram.webhookSecret;
  if (!expected || typeof received !== 'string' || received.length === 0) return false;
  const a = Buffer.from(String(received));
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    // Still do a comparison to keep timing uniform.
    crypto.timingSafeEqual(b, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/** Admin authorization uses the numeric Telegram ID allowlist only. */
function isAdminTelegramId(telegramId) {
  const id = String(telegramId);
  return config.admin.ids.includes(id);
}

/** Validate a Telegram update payload shape. Returns normalized update or null. */
function validateUpdate(update) {
  if (!update || typeof update !== 'object') return null;
  const updateId = Number(update.update_id);
  if (!Number.isInteger(updateId) || updateId <= 0) return null;
  return { updateId, ...update };
}

/** Private-chat policy: only private (type === 'private') chats are served. */
function isPrivateChat(chat) {
  return !!chat && chat.type === 'private' && Number.isFinite(Number(chat.id));
}

/** Clamp + sanitize user text input. */
function sanitizeUserInput(text, maxLen = config.limits.maxInputLength) {
  if (typeof text !== 'string') return { text: '', truncated: false, originalLength: 0 };
  const trimmed = text.trim();
  if (trimmed.length > maxLen) {
    return { text: trimmed.slice(0, maxLen), truncated: true, originalLength: trimmed.length };
  }
  return { text: trimmed, truncated: false, originalLength: trimmed.length };
}

/** Remove potential secrets from a string before logging. */
function redactSecrets(str) {
  let s = String(str ?? '');
  s = s.replace(/sk-[A-Za-z0-9_-]{10,}/g, 'sk-[REDACTED]');
  s = s.replace(/\d{8,}:[A-Za-z0-9_-]{30,}/g, '[BOT_TOKEN_REDACTED]');
  s = s.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  s = s.replace(/(mongodb(?:\+srv)?:\/\/[^\s]+@)[^\s]+/gi, '$1[REDACTED]');
  return s;
}

/** Per-user rate limiting stored in MongoDB (usage collection meta field), not memory. */
async function checkRateLimit(usageRepo, ownerId) {
  const windowKey = `rl:${new Date().toISOString().slice(0, 16)}`; // per-minute
  const limit = config.limits.perUserRateLimitPerMinute;
  const res = await usageRepo.usage.findOneAndUpdate(
    { ownerId: String(ownerId), day: windowKey },
    { $inc: { count: 1 }, $setOnInsert: { meta: true } },
    { upsert: true, returnDocument: 'after' }
  );
  return { allowed: res.count <= limit, used: res.count, limit };
}

module.exports = {
  verifyWebhookSecret,
  isAdminTelegramId,
  validateUpdate,
  isPrivateChat,
  sanitizeUserInput,
  redactSecrets,
  checkRateLimit,
};
