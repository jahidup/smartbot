// Chat + message repositories. Every chat/message is owned by a Telegram user id.

class ChatRepository {
  constructor(chats) {
    this.chats = chats;
  }

  async createChat(ownerId, title = 'New chat') {
    const doc = {
      ownerId: String(ownerId),
      title: title.slice(0, 120),
      createdAt: new Date(),
      updatedAt: new Date(),
      messageCount: 0,
    };
    const res = await this.chats.insertOne(doc);
    return { _id: res.insertedId, ...doc };
  }

  /** Ownership enforced by ownerId in the query. */
  async getOwnedChat(ownerId, chatId) {
    const { ObjectId } = require('mongodb');
    if (!ObjectId.isValid(chatId)) return null;
    return this.chats.findOne({ _id: new ObjectId(String(chatId)), ownerId: String(ownerId) });
  }

  async getChat(chatId) {
    const { ObjectId } = require('mongodb');
    if (!ObjectId.isValid(chatId)) return null;
    return this.chats.findOne({ _id: new ObjectId(String(chatId)) });
  }

  async touch(chatId) {
    const { ObjectId } = require('mongodb');
    await this.chats.updateOne(
      { _id: new ObjectId(String(chatId)) },
      { $set: { updatedAt: new Date() }, $inc: { messageCount: 2 } }
    );
  }

  async resetChat(ownerId, chatId) {
    const chat = await this.getOwnedChat(ownerId, chatId);
    if (!chat) return null;
    const { ObjectId } = require('mongodb');
    await this.chats.updateOne(
      { _id: new ObjectId(String(chatId)) },
      { $set: { updatedAt: new Date(), messageCount: 0 } }
    );
    return chat;
  }

  async listForOwner(ownerId, limit = 50) {
    return this.chats
      .find({ ownerId: String(ownerId) })
      .sort({ updatedAt: -1 })
      .limit(limit)
      .toArray();
  }

  async listAll({ page = 1, perPage = 20, ownerId = '' } = {}) {
    const query = ownerId ? { ownerId: String(ownerId) } : {};
    const total = await this.chats.countDocuments(query);
    const items = await this.chats
      .find(query)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage)
      .toArray();
    return { total, items, page, perPage };
  }
}

class MessageRepository {
  constructor(messages) {
    this.messages = messages;
  }

  /** Latest history for a chat in chronological order, bounded by the window. */
  async getHistory(chatId, limit = 20) {
    const { ObjectId } = require('mongodb');
    if (!ObjectId.isValid(chatId)) return [];
    const latest = await this.messages
      .find({ chatId: new ObjectId(String(chatId)) })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
    return latest.reverse(); // chronological
  }

  async addMessage({ chatId, ownerId, role, content, model = null, status = 'ok', usage = null }) {
    const { ObjectId } = require('mongodb');
    const doc = {
      chatId: new ObjectId(String(chatId)),
      ownerId: String(ownerId),
      role, // 'user' | 'assistant' | 'system'
      content,
      model,
      status, // 'ok' | 'failed'
      usage, // { prompt_tokens, completion_tokens } or null
      createdAt: new Date(),
    };
    const res = await this.messages.insertOne(doc);
    return { _id: res.insertedId, ...doc };
  }

  async clearChat(chatId) {
    const { ObjectId } = require('mongodb');
    await this.messages.deleteMany({ chatId: new ObjectId(String(chatId)) });
  }

  async countAll() {
    return this.messages.countDocuments({});
  }

  async countSince(date) {
    return this.messages.countDocuments({ createdAt: { $gte: date } });
  }

  async listForChat(chatId, limit = 100) {
    const { ObjectId } = require('mongodb');
    if (!ObjectId.isValid(chatId)) return [];
    return this.messages
      .find({ chatId: new ObjectId(String(chatId)) })
      .sort({ createdAt: 1 })
      .limit(limit)
      .toArray();
  }
}

module.exports = { ChatRepository, MessageRepository };
