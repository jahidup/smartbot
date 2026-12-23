// Unit tests: security helpers — webhook secret, admin auth, input validation.
const { verifyWebhookSecret, isAdminTelegramId, validateUpdate, isPrivateChat, sanitizeUserInput, redactSecrets } = require('../../lib/security');

describe('verifyWebhookSecret', () => {
  test('accepts correct secret', () => {
    expect(verifyWebhookSecret('test-secret-token-abcdef123456')).toBe(true);
  });
  test('rejects wrong secret', () => {
    expect(verifyWebhookSecret('wrong-secret')).toBe(false);
  });
  test('rejects missing/empty secret', () => {
    expect(verifyWebhookSecret(undefined)).toBe(false);
    expect(verifyWebhookSecret('')).toBe(false);
    expect(verifyWebhookSecret(null)).toBe(false);
  });
});

describe('isAdminTelegramId', () => {
  test('accepts allowlisted numeric IDs', () => {
    expect(isAdminTelegramId('100000001')).toBe(true);
    expect(isAdminTelegramId(100000002)).toBe(true);
  });
  test('rejects non-admin IDs and usernames', () => {
    expect(isAdminTelegramId('999999')).toBe(false);
    expect(isAdminTelegramId('admin')).toBe(false); // never trust usernames
    expect(isAdminTelegramId('')).toBe(false);
  });
});

describe('validateUpdate', () => {
  test('accepts a valid update and normalizes updateId', () => {
    const u = validateUpdate({ update_id: 42, message: {} });
    expect(u.updateId).toBe(42);
  });
  test('rejects invalid payloads', () => {
    expect(validateUpdate(null)).toBeNull();
    expect(validateUpdate({})).toBeNull();
    expect(validateUpdate({ update_id: 'x' })).toBeNull();
    expect(validateUpdate({ update_id: -5 })).toBeNull();
  });
});

describe('isPrivateChat', () => {
  test('accepts private chats only', () => {
    expect(isPrivateChat({ id: 1, type: 'private' })).toBe(true);
    expect(isPrivateChat({ id: -1, type: 'group' })).toBe(false);
    expect(isPrivateChat(null)).toBe(false);
  });
});

describe('sanitizeUserInput', () => {
  test('trims and returns text unchanged within limit', () => {
    const r = sanitizeUserInput('  hello  ', 100);
    expect(r).toEqual({ text: 'hello', truncated: false, originalLength: 5 });
  });
  test('truncates overlong input and flags it', () => {
    const r = sanitizeUserInput('a'.repeat(150), 100);
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBe(100);
  });
  test('rejects non-strings', () => {
    expect(sanitizeUserInput(12345).text).toBe('');
  });
});

describe('redactSecrets', () => {
  test('redacts API keys, bot tokens and mongo URIs', () => {
    const out = redactSecrets('key sk-abcdefghijk123 token 123456789:AAFFgg123456789012345678901234567890 mongo mongodb+srv://u:p@host/db');
    expect(out).not.toContain('sk-abcdefghijk123');
    expect(out).not.toContain('AAFFgg123456789012345678901234567890');
    expect(out).toContain('[REDACTED]');
    expect(out).toContain('[BOT_TOKEN_REDACTED]');
  });
});
