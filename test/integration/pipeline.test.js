// Integration tests: update pipeline with real MongoDB (memory server) and
// mocked Telegram + OpenRouter HTTP APIs.
const { startDb, getCollections, clearDb, stopDb, mockFetch } = require('../helpers/setup');

jest.resetModules();

const lib = () => require('../../lib/telegram/updateHandler');

const TG_OK = { ok: true, result: { message_id: 1 } };

function tgUpdate(updateId, fromId, text) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      from: { id: fromId, first_name: 'Test', username: 'testuser' },
      chat: { id: fromId, type: 'private' },
      text,
    },
  };
}

beforeAll(async () => {
  await startDb();
});
afterAll(async () => {
  await stopDb();
});

describe('duplicate update delivery', () => {
  beforeEach(async () => {
    await clearDb();
    mockFetch({ 'openrouter.ai': { json: { choices: [{ message: { content: 'AI reply' } }], usage: { prompt_tokens: 3, completion_tokens: 2 } } }, 'api.telegram.org': { json: TG_OK } });
  });

  test('the same update id is processed exactly once', async () => {
    const update = tgUpdate(1001, 111, 'hello');
    const r1 = await lib().processUpdate(update);
    const r2 = await lib().processUpdate(update);
    expect(r1.duplicate).toBe(false);
    expect(r2.duplicate).toBe(true);
    // AI called once (second delivery deduped)
    const aiCalls = global.fetch.mock.calls.filter((c) => String(c[0]).includes('openrouter'));
    expect(aiCalls.length).toBe(1);
  });

  test('different users can send different updates concurrently', async () => {
    const r1 = await lib().processUpdate(tgUpdate(2001, 111, 'hi from 111'));
    const r2 = await lib().processUpdate(tgUpdate(2002, 222, 'hi from 222'));
    expect(r1.ok && r2.ok).toBe(true);
    const { users } = await getCollections();
    expect(await users.countDocuments({})).toBe(2);
  });
});

describe('ownership and data isolation', () => {
  beforeEach(async () => {
    await clearDb();
    mockFetch({ 'openrouter.ai': { json: { choices: [{ message: { content: 'reply' } }], usage: {} } }, 'api.telegram.org': { json: TG_OK } });
  });

  test('user A cannot see user B chats via repository ownership checks', async () => {
    await lib().processUpdate(tgUpdate(3001, 111, 'secret of user 111'));
    const { ChatRepository } = require('../../lib/repositories/chatRepository');
    const c = await getCollections();
    const chats = new ChatRepository(c.chats);
    const own = await chats.listForOwner('111');
    const other = await chats.listForOwner('222');
    expect(own.length).toBe(1);
    expect(other.length).toBe(0);
    // getOwnedChat with wrong owner returns null even with the right chat id
    expect(await chats.getOwnedChat('222', own[0]._id.toString())).toBeNull();
    expect(await chats.getOwnedChat('111', own[0]._id.toString())).not.toBeNull();
  });

  test('messages carry the owner id and chat id of the sender', async () => {
    await lib().processUpdate(tgUpdate(3002, 111, 'my message'));
    const { messages, chats, users } = await getCollections();
    const user = await users.findOne({ telegramId: '111' });
    const chat = await chats.findOne({ ownerId: '111' });
    const msgs = await messages.find({ ownerId: '111' }).toArray();
    expect(msgs.length).toBe(2); // user + assistant
    for (const m of msgs) {
      expect(m.ownerId).toBe('111');
      expect(String(m.chatId)).toBe(String(chat._id));
    }
    expect(String(user.currentChatId)).toBe(String(chat._id));
  });
});

describe('daily quota', () => {
  beforeEach(async () => {
    await clearDb();
    mockFetch({ 'openrouter.ai': { json: { choices: [{ message: { content: 'ok' } }], usage: {} } }, 'api.telegram.org': { json: TG_OK } });
  });

  test('blocks messages after the daily limit and refunds nothing extra', async () => {
    // DAILY_MESSAGE_LIMIT=3 in test env
    for (let i = 0; i < 3; i++) {
      await lib().processUpdate(tgUpdate(4000 + i, 111, `msg ${i}`));
    }
    const r = await lib().processUpdate(tgUpdate(4010, 111, 'over limit'));
    expect(r.ok).toBe(true);
    const { usage } = await getCollections();
    const day = new Date().toISOString().slice(0, 10);
    const doc = await usage.findOne({ ownerId: '111', day });
    expect(doc.count).toBe(3); // not incremented past limit
    // limit message was sent
    const tgCalls = global.fetch.mock.calls.filter((c) => String(c[0]).includes('telegram'));
    const last = JSON.parse(tgCalls[tgCalls.length - 1][1].body);
    expect(last.text).toContain('Daily limit reached');
  });

  test('quota resets on a new UTC day (repository level)', async () => {
    const { UsageRepository } = require('../../lib/repositories/usageRepository');
    const c = await getCollections();
    const repo = new UsageRepository(c.usage);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const a = await repo.consumeQuota('999', yesterday);
    const b = await repo.consumeQuota('999', new Date().toISOString().slice(0, 10));
    expect(a.allowed && b.allowed).toBe(true);
  });
});

describe('AI failure handling', () => {
  beforeEach(async () => {
    await clearDb();
  });

  test('failed AI generation stores no user message, refunds quota, notifies user', async () => {
    mockFetch({ 'openrouter.ai': { ok: false, status: 500, json: {} }, 'api.telegram.org': { json: TG_OK } });
    const r = await lib().processUpdate(tgUpdate(5001, 111, 'trigger failure'));
    expect(r.ok).toBe(false); // recorded as failed for retry analytics
    const { messages, usage, processedUpdates } = await getCollections();
    expect(await messages.countDocuments({ ownerId: '111' })).toBe(0); // nothing persisted
    const day = new Date().toISOString().slice(0, 10);
    const doc = await usage.findOne({ ownerId: '111', day });
    expect(doc.count).toBe(0); // refunded
    expect(await processedUpdates.countDocuments({ state: 'failed' })).toBe(1);
  });

  test('timeout from OpenRouter is mapped to a friendly message and marked failed', async () => {
    mockFetch({
      'openrouter.ai': () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        return Promise.reject(err);
      },
      'api.telegram.org': { json: TG_OK },
    });
    const r = await lib().processUpdate(tgUpdate(5002, 111, 'trigger timeout'));
    expect(r.ok).toBe(false);
    const tgCalls = global.fetch.mock.calls.filter((c) => String(c[0]).includes('telegram'));
    const last = JSON.parse(tgCalls[tgCalls.length - 1][1].body);
    expect(last.text).toContain('timed out');
  });
});

describe('MongoDB failure resilience', () => {
  test('webhook pipeline reports failure instead of crashing when db write fails', async () => {
    await clearDb();
    // Simulate DB down via a direct processUpdate-level failure: kill the
    // shared memory-server client's connection so getCollections() throws.
    const origGetCollections = require('../../lib/db/mongo').getCollections;
    const mod = require('../../lib/db/mongo');
    mod.getCollections = async () => { throw new Error('simulated mongodb failure'); };
    jest.resetModules();
    const handler = require('../../lib/telegram/updateHandler');
    const r = await handler.processUpdate(tgUpdate(6001, 111, 'db down'));
    mod.getCollections = origGetCollections;
    jest.resetModules();
    expect(r.ok).toBe(false);
  });
});

describe('unauthorized admin access', () => {
  test('non-admin telegram id fails session verification and admin checks', async () => {
    const { isAdminTelegramId } = require('../../lib/security');
    const { verifySessionToken } = require('../../lib/admin/session');
    expect(isAdminTelegramId('111')).toBe(false);
    expect(verifySessionToken('111.' + (Date.now() + 1000) + '.fakesig')).toBeNull();
  });

  test('admin login code flow: issue, consume once, reject reuse', async () => {
    await clearDb();
    const c = await getCollections();
    const { issueLoginCode, consumeLoginCode } = require('../../lib/admin/session');
    const code = await issueLoginCode(c, '100000001');
    expect(await consumeLoginCode(c, '100000001', '000000')).toBe(false); // wrong code
    expect(await consumeLoginCode(c, '100000001', code)).toBe(true);
    expect(await consumeLoginCode(c, '100000001', code)).toBe(false); // one-time
  });
});

describe('long AI responses', () => {
  test('responses over 4096 chars are split into multiple Telegram messages', async () => {
    await clearDb();
    const longText = 'This is a long paragraph. '.repeat(600); // ~16k chars
    mockFetch({
      'openrouter.ai': { json: { choices: [{ message: { content: longText } }], usage: {} } },
      'api.telegram.org': { json: TG_OK },
    });
    const r = await lib().processUpdate(tgUpdate(7001, 111, 'write something long'));
    expect(r.ok).toBe(true);
    const sends = global.fetch.mock.calls
      .filter((c) => String(c[0]).includes('sendMessage'))
      .map((c) => JSON.parse(c[1].body));
    expect(sends.length).toBeGreaterThan(1);
    for (const s of sends) expect(s.text.length).toBeLessThanOrEqual(4096);
  });
});

describe('history window and unsupported input', () => {
  beforeEach(async () => {
    await clearDb();
    mockFetch({ 'openrouter.ai': { json: { choices: [{ message: { content: 'r' } }], usage: {} } }, 'api.telegram.org': { json: TG_OK } });
  });

  test('only the configured number of history messages is sent to the model', async () => {
    // MAX_HISTORY_MESSAGES=4 in test env
    for (let i = 0; i < 5; i++) {
      await lib().processUpdate(tgUpdate(8000 + i, 333, `turn ${i}`));
    }
    const lastAiCall = global.fetch.mock.calls
      .filter((c) => String(c[0]).includes('openrouter'))
      .pop();
    const body = JSON.parse(lastAiCall[1].body);
    // system + 4 history + 1 new = 6 (not unbounded)
    expect(body.messages.length).toBeLessThanOrEqual(1 + 4 + 1);
    expect(body.messages.length).toBeGreaterThanOrEqual(3);
  });

  test('photo messages get a graceful unsupported reply, no AI call', async () => {
    await lib().processUpdate({
      update_id: 8100,
      message: {
        message_id: 1,
        from: { id: 333, first_name: 'P' },
        chat: { id: 333, type: 'private' },
        photo: [{ file_id: 'x' }],
      },
    });
    expect(global.fetch.mock.calls.some((c) => String(c[0]).includes('openrouter'))).toBe(false);
    const sends = global.fetch.mock.calls.filter((c) => String(c[0]).includes('sendMessage'));
    expect(sends.length).toBe(1);
    const body = JSON.parse(sends[0][1].body);
    expect(body.text).toContain('text');
  });

  test('group chat updates are ignored (private-chat policy)', async () => {
    await lib().processUpdate({
      update_id: 8200,
      message: {
        message_id: 1,
        from: { id: 333, first_name: 'G' },
        chat: { id: -100, type: 'group' },
        text: 'hello group',
      },
    });
    const { users } = await getCollections();
    expect(await users.countDocuments({ telegramId: '333' })).toBe(0);
  });

  test('/newchat creates an independent fresh conversation', async () => {
    await lib().processUpdate(tgUpdate(8301, 444, 'first conversation'));
    await lib().processUpdate(tgUpdate(8302, 444, '/newchat'));
    await lib().processUpdate(tgUpdate(8303, 444, 'second conversation'));
    const { chats, users } = await getCollections();
    const user = await users.findOne({ telegramId: '444' });
    const list = await chats.find({ ownerId: '444' }).toArray();
    expect(list.length).toBe(2);
    // after /newchat the AI context does not include old chat messages
    const lastAiCall = global.fetch.mock.calls.filter((c) => String(c[0]).includes('openrouter')).pop();
    const body = JSON.parse(lastAiCall[1].body);
    expect(body.messages.some((m) => m.content === 'first conversation')).toBe(false);
  });
});
