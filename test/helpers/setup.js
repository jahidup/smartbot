// Shared test setup: env vars + MongoDB memory server + collection helpers.
const { MongoMemoryServer } = require('mongodb-memory-server');
const { MongoClient } = require('mongodb');

process.env.TELEGRAM_WEBHOOK_SECRET = 'test-secret-token-abcdef123456';
process.env.TELEGRAM_BOT_TOKEN = '123:test-token';
process.env.OPENROUTER_API_KEY = 'sk-or-v1-test-key';
process.env.ADMIN_IDS = '100000001,100000002';
process.env.MONGODB_DB_NAME = 'jahid_ai_test';
process.env.DAILY_MESSAGE_LIMIT = '3';
process.env.MAX_HISTORY_MESSAGES = '4';
process.env.MAX_INPUT_LENGTH = '100';
process.env.RATE_LIMIT_PER_MINUTE = '5';
process.env.ADMIN_SESSION_SECRET = 'test-session-secret';
process.env.OPENROUTER_TIMEOUT_MS = '2000';
process.env.OPENROUTER_MAX_RETRIES = '1';

let mongod = null;
let client = null;

async function startDb() {
  if (mongod) return;
  mongod = await MongoMemoryServer.create();
  client = new MongoClient(mongod.getUri());
  await client.connect();
  process.env.MONGODB_URI = mongod.getUri();
}

async function getCollections() {
  await startDb();
  const db = client.db('jahid_ai_test');
  return {
    db,
    users: db.collection('users'),
    chats: db.collection('chats'),
    messages: db.collection('messages'),
    usage: db.collection('usage'),
    processedUpdates: db.collection('processed_updates'),
    settings: db.collection('settings'),
    adminLogs: db.collection('admin_logs'),
    broadcasts: db.collection('broadcasts'),
  };
}

async function clearDb() {
  if (!client) return;
  const db = client.db('jahid_ai_test');
  await Promise.all(
    ['users', 'chats', 'messages', 'usage', 'processed_updates', 'settings', 'admin_logs', 'broadcasts']
      .map((c) => db.collection(c).deleteMany({}))
  );
}

async function stopDb() {
  if (client) await client.close().catch(() => {});
  if (mongod) await mongod.stop().catch(() => {});
  client = null;
  mongod = null;
}

/** Mock global fetch for Telegram + OpenRouter calls. */
function mockFetch(handlers = {}) {
  const calls = [];
  const impl = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    console.error('MOCK DEBUG keys:', Object.keys(handlers), 'url:', String(url).slice(0,50)); const key = Object.keys(handlers).find((k) => String(url).includes(k));
    if (!key) throw new Error(`Unexpected fetch: ${url}`);
    const handler = handlers[key];
    const result = typeof handler === 'function' ? await handler(JSON.parse(opts.body || '{}'), opts) : handler;
    if (result instanceof Response) return result;
    return {
      ok: result.ok ?? true,
      status: result.status ?? 200,
      json: async () => result.json,
    };
  };
  global.fetch = jest.fn(impl);
  return { calls };
}

module.exports = { startDb, getCollections, clearDb, stopDb, mockFetch };
