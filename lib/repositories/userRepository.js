// User repository. Telegram numeric IDs are stored as strings.
const { ObjectId } = require('mongodb');
const { config, defaultModel } = require('../config');

function todayUTC() {
  return new Date().toISOString().slice(0, 10);
}

class UserRepository {
  constructor(users) {
    this.users = users;
  }

  async ensureUser({ telegramId, username, firstName, lastName }) {
    const now = new Date();
    const doc = {
      telegramId: String(telegramId),
      username: username || null,
      name: [firstName, lastName].filter(Boolean).join(' ') || null,
      status: 'active',
      selectedModel: defaultModel(),
      currentChatId: null,
      dailyQuota: config.limits.dailyMessageLimit,
      registeredAt: now,
      lastSeenAt: now,
    };
    const res = await this.users.findOneAndUpdate(
      { telegramId: String(telegramId) },
      {
        $setOnInsert: {
          status: 'active',
          selectedModel: defaultModel(),
          currentChatId: null,
          dailyQuota: config.limits.dailyMessageLimit,
          registeredAt: now,
        },
        $set: {
          username: username || null,
          name: doc.name,
          lastSeenAt: now,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    return res;
  }

  async getByTelegramId(telegramId) {
    return this.users.findOne({ telegramId: String(telegramId) });
  }

  async touch(telegramId) {
    await this.users.updateOne(
      { telegramId: String(telegramId) },
      { $set: { lastSeenAt: new Date() } }
    );
  }

  async setSelectedModel(telegramId, modelId) {
    await this.users.updateOne(
      { telegramId: String(telegramId) },
      { $set: { selectedModel: modelId, lastSeenAt: new Date() } }
    );
  }

  async setCurrentChat(telegramId, chatId) {
    await this.users.updateOne(
      { telegramId: String(telegramId) },
      { $set: { currentChatId: chatId, lastSeenAt: new Date() } }
    );
  }

  async setStatus(telegramId, status) {
    await this.users.updateOne(
      { telegramId: String(telegramId) },
      { $set: { status, lastSeenAt: new Date() } }
    );
  }

  /** Delete a user and every owned chat/message/usage record (account deletion). */
  async deleteAccount(collections, telegramId) {
    const tid = String(telegramId);
    const session = null;
    const chatIds = (await collections.chats.find({ ownerId: tid }, { projection: { _id: 1 } }).toArray()).map((c) => c._id);
    const ops = [
      collections.messages.deleteMany({ ownerId: tid }),
      collections.chats.deleteMany({ ownerId: tid }),
      collections.usage.deleteMany({ ownerId: tid }),
      this.users.deleteOne({ telegramId: tid }),
    ];
    if (chatIds.length) {
      ops.push(collections.messages.deleteMany({ chatId: { $in: chatIds } }));
    }
    await Promise.all(ops);
    return { deletedChats: chatIds.length, session };
  }

  async countAll() {
    return this.users.countDocuments({});
  }

  async list({ page = 1, perPage = 20, search = '', status = '' } = {}) {
    const query = {};
    if (search) {
      const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ telegramId: re }, { username: re }, { name: re }];
    }
    if (status) query.status = status;
    const total = await this.users.countDocuments(query);
    const items = await this.users
      .find(query)
      .sort({ lastSeenAt: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage)
      .toArray();
    return { total, items, page, perPage };
  }

  async activeSince(date) {
    return this.users.countDocuments({ lastSeenAt: { $gte: date } });
  }

  async allActiveIds() {
    return this.users
      .find({ status: 'active' }, { projection: { telegramId: 1 } })
      .map((u) => u.telegramId)
      .toArray();
  }
}

module.exports = { UserRepository, todayUTC, ObjectId };
