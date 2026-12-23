// Admin logs + broadcasts repositories.

class AdminLogRepository {
  constructor(adminLogs) {
    this.adminLogs = adminLogs;
  }

  async log({ adminId, action, target = null, detail = null }) {
    await this.adminLogs.insertOne({
      adminId: String(adminId),
      action,
      target: target ? String(target) : null,
      detail: detail ? String(detail).slice(0, 1000) : null,
      createdAt: new Date(),
    });
  }

  async list({ page = 1, perPage = 20 } = {}) {
    const total = await this.adminLogs.countDocuments({});
    const items = await this.adminLogs
      .find({})
      .sort({ createdAt: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage)
      .toArray();
    return { total, items, page, perPage };
  }
}

class BroadcastRepository {
  constructor(broadcasts) {
    this.broadcasts = broadcasts;
  }

  async create({ adminId, text, parseMode = 'HTML', totalTargets, sent = 0, failed = 0, status = 'pending' }) {
    const doc = {
      adminId: String(adminId),
      text,
      parseMode,
      totalTargets,
      sent,
      failed,
      status, // pending | running | completed | failed
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const res = await this.broadcasts.insertOne(doc);
    return { _id: res.insertedId, ...doc };
  }

  async updateStats(id, patch) {
    const { ObjectId } = require('mongodb');
    await this.broadcasts.updateOne(
      { _id: new ObjectId(String(id)) },
      { $set: { ...patch, updatedAt: new Date() } }
    );
  }

  async list({ page = 1, perPage = 10 } = {}) {
    const total = await this.broadcasts.countDocuments({});
    const items = await this.broadcasts
      .find({})
      .sort({ createdAt: -1 })
      .skip((page - 1) * perPage)
      .limit(perPage)
      .toArray();
    return { total, items, page, perPage };
  }
}

module.exports = { AdminLogRepository, BroadcastRepository };
