// MongoDB connection + collection/index bootstrap for serverless (Vercel) use.
const { MongoClient } = require('mongodb');
const { config } = require('../config');

let clientPromise = null;

function getClient() {
  if (!clientPromise) {
    // Read at connect time so late-set env vars (e.g. tests) are honored.
    const uri = process.env.MONGODB_URI || config.mongo.uri;
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });
    clientPromise = client.connect().catch((err) => {
      clientPromise = null; // allow retry on next invocation
      throw err;
    });
  }
  return clientPromise;
}

async function getDb() {
  const client = await getClient();
  return client.db(config.mongo.dbName);
}

async function getCollections() {
  const db = await getDb();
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

let indexesPromise = null;

/** Create all indexes. Idempotent; run once per process. */
async function ensureIndexes() {
  if (!indexesPromise) {
    indexesPromise = createIndexes().catch((err) => {
      indexesPromise = null; // allow retry on next invocation
      throw err;
    });
  }
  return indexesPromise;
}

async function createIndexes() {
  const c = await getCollections();
  await c.users.createIndex({ telegramId: 1 }, { unique: true });
  await c.chats.createIndex({ ownerId: 1, createdAt: -1 });
  await c.chats.createIndex({ ownerId: 1, isActive: 1 });
  await c.messages.createIndex({ chatId: 1, createdAt: 1 });
  await c.messages.createIndex({ ownerId: 1, createdAt: -1 });
  await c.usage.createIndex({ ownerId: 1, day: 1 }, { unique: true });
  await c.usage.createIndex({ day: 1, model: 1 });
  await c.processedUpdates.createIndex({ updateId: 1 }, { unique: true });
  await c.processedUpdates.createIndex({ state: 1, updatedAt: 1 });
  await c.processedUpdates.createIndex({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 });
  await c.adminLogs.createIndex({ createdAt: -1 });
  await c.broadcasts.createIndex({ createdAt: -1 });
  await c.settings.createIndex({ key: 1 }, { unique: true });
}

module.exports = { getDb, getCollections, ensureIndexes, getClient };
