// Unit tests: model allowlist + admin session tokens.
const { isAllowedModel, defaultModel, config } = require('../../lib/config');
const { createSessionToken, verifySessionToken, checkSameOrigin } = require('../../lib/admin/session');

describe('model allowlist', () => {
  test('allowlisted model ids are accepted', () => {
    expect(isAllowedModel('openai/gpt-4o-mini')).toBe(true);
    expect(isAllowedModel('google/gemini-2.0-flash-001')).toBe(true);
  });
  test('unknown or injected model ids are rejected', () => {
    expect(isAllowedModel('gpt-4')).toBe(false);
    expect(isAllowedModel('')).toBe(false);
    expect(isAllowedModel('openai/gpt-4o-mini;drop')).toBe(false);
    expect(isAllowedModel('some/unchecked-model')).toBe(false);
  });
  test('default model resolves to an allowlisted model', () => {
    expect(isAllowedModel(defaultModel())).toBe(true);
  });
  test('allowlist entries carry pricing metadata', () => {
    for (const m of config.openrouter.allowlist) {
      expect(typeof m.id).toBe('string');
      expect(typeof m.inputPer1M).toBe('number');
      expect(typeof m.outputPer1M).toBe('number');
    }
  });
});

describe('admin session tokens', () => {
  test('roundtrip: create then verify returns admin id', () => {
    const token = createSessionToken('100000001');
    expect(verifySessionToken(token)).toBe('100000001');
  });
  test('tampered token is rejected', () => {
    const token = createSessionToken('100000001');
    expect(verifySessionToken(token + 'x')).toBeNull();
    expect(verifySessionToken('100000001.99999999999.deadbeef')).toBeNull();
    expect(verifySessionToken('a.b.c')).toBeNull();
    expect(verifySessionToken(null)).toBeNull();
  });
  test('expired token is rejected', () => {
    const old = createSessionToken('100000001');
    const [id] = old.split('.');
    const expiry = Date.now() - 1000;
    // forge an expired payload with a valid HMAC for that payload
    const crypto = require('crypto');
    const sig = crypto.createHmac('sha256', process.env.ADMIN_SESSION_SECRET || 'jahid-dev-secret-change-me')
      .update(`${id}.${expiry}`).digest('hex');
    expect(verifySessionToken(`${id}.${expiry}.${sig}`)).toBeNull();
  });
  test('valid token for non-admin id is rejected (allowlist enforced)', () => {
    const crypto = require('crypto');
    const id = '555000000'; // not in ADMIN_IDS
    const expiry = Date.now() + 60000;
    const sig = crypto.createHmac('sha256', process.env.ADMIN_SESSION_SECRET || 'jahid-dev-secret-change-me')
      .update(`${id}.${expiry}`).digest('hex');
    expect(verifySessionToken(`${id}.${expiry}.${sig}`)).toBeNull();
  });
});

describe('checkSameOrigin (CSRF)', () => {
  const mk = (origin, host) => ({
    headers: { get: (k) => ({ origin, host }[k]) ?? null },
  });
  test('matching origin passes', () => {
    expect(checkSameOrigin(mk('https://app.vercel.app', 'app.vercel.app'))).toBe(true);
  });
  test('mismatched origin fails', () => {
    expect(checkSameOrigin(mk('https://evil.com', 'app.vercel.app'))).toBe(false);
  });
  test('no origin (non-browser) passes', () => {
    expect(checkSameOrigin(mk(null, 'app.vercel.app'))).toBe(true);
  });
});
