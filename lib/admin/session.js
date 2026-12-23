// Admin session: signed cookie (HMAC), Telegram ID allowlist, one-time login codes.
// Codes are stored in MongoDB with TTL so nothing depends on memory.
const crypto = require('crypto');
const { config } = require('../config');

const CODE_TTL_MS = 10 * 60 * 1000;

function hmac(data) {
  const secret = config.session.secret || 'jahid-dev-secret-change-me';
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

/** Create a one-time login code for an admin Telegram ID (valid 10 min). */
async function issueLoginCode(collections, telegramId) {
  const code = String(crypto.randomInt(100000, 999999));
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);
  await collections.settings.updateOne(
    { key: `admin_code:${telegramId}` },
    { $set: { key: `admin_code:${telegramId}`, code, expiresAt, used: false, createdAt: new Date() } },
    { upsert: true }
  );
  return code;
}

/** Verify + consume a login code. Returns true exactly once. */
async function consumeLoginCode(collections, telegramId, code) {
  const doc = await collections.settings.findOne({ key: `admin_code:${telegramId}` });
  if (!doc) return false;
  if (doc.used || doc.expiresAt < new Date()) return false;
  const a = Buffer.from(String(doc.code));
  const b = Buffer.from(String(code));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  await collections.settings.updateOne(
    { key: `admin_code:${telegramId}`, used: false },
    { $set: { used: true } }
  );
  return true;
}

/** Create a signed session token: telegramId.expiry.signature. */
function createSessionToken(telegramId) {
  const expiry = Date.now() + config.session.ttlMs;
  const payload = `${telegramId}.${expiry}`;
  return `${payload}.${hmac(payload)}`;
}

/** Verify a session token; returns telegramId or null. Also checks admin allowlist. */
function verifySessionToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [telegramId, expiry, sig] = parts;
  const expected = hmac(`${telegramId}.${expiry}`);
  const a = Buffer.from(String(sig));
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(expiry) < Date.now()) return null;
  const { isAdminTelegramId } = require('../security');
  if (!isAdminTelegramId(telegramId)) return null;
  return String(telegramId);
}

/** CSRF: require same-origin (or no-origin server-side curl) for mutating admin requests. */
function checkSameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true; // non-browser client; session cookie still required
  const host = request.headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

module.exports = {
  issueLoginCode,
  consumeLoginCode,
  createSessionToken,
  verifySessionToken,
  checkSameOrigin,
};
