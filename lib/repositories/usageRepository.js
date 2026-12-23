// Usage repository: UTC-day keyed daily quotas and per-model token usage.
const { config } = require('../config');

function todayUTC() {
  return new Date().toISOString().slice(0, 10);
}

class UsageRepository {
  constructor(usage) {
    this.usage = usage;
  }

  /**
   * Atomically consume one unit of daily quota.
   * Returns { allowed, used } - allowed is false when the daily limit is hit.
   */
  async consumeQuota(ownerId, day = todayUTC()) {
    const limit = config.limits.dailyMessageLimit;
    const res = await this.usage.findOneAndUpdate(
      { ownerId: String(ownerId), day },
      {
        $inc: { count: 1 },
        $setOnInsert: { ownerId: String(ownerId), day, createdAt: new Date() },
      },
      { upsert: true, returnDocument: 'after' }
    );
    return { allowed: res.count <= limit, used: res.count, limit };
  }

  /**
   * Roll back a quota unit (e.g. AI generation failed after the increment).
   */
  async refundQuota(ownerId, day = todayUTC()) {
    await this.usage.updateOne(
      { ownerId: String(ownerId), day },
      { $inc: { count: -1 } }
    );
  }

  async getToday(ownerId, day = todayUTC()) {
    return this.usage.findOne({ ownerId: String(ownerId), day });
  }

  /** Record per-model token usage for analytics. */
  async recordUsage({ ownerId, model, promptTokens, completionTokens, costUsd = 0, latencyMs = 0, error = false, day = todayUTC() }) {
    await this.usage.updateOne(
      { ownerId: String(ownerId), day },
      {
        $setOnInsert: { ownerId: String(ownerId), day, createdAt: new Date() },
        $inc: {
          [`models.${model}.requests`]: 1,
          [`models.${model}.promptTokens`]: promptTokens || 0,
          [`models.${model}.completionTokens`]: completionTokens || 0,
          [`models.${model}.costUsd`]: costUsd || 0,
          [`models.${model}.errors`]: error ? 1 : 0,
          [`models.${model}.latencyMsTotal`]: latencyMs || 0,
          ...(error ? { errors: 1 } : {}),
        },
      },
      { upsert: true }
    );
  }

  /** Aggregates for a day range: per-day totals. */
  async dailyAggregate(fromDay, toDay) {
    return this.usage
      .aggregate([
        { $match: { day: { $gte: fromDay, $lte: toDay } } },
        {
          $group: {
            _id: '$day',
            messages: { $sum: '$count' },
            errors: { $sum: '$errors' },
            users: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray();
  }

  /** Per-model totals across a day range. */
  async modelAggregate(fromDay, toDay) {
    const rows = await this.usage
      .find({ day: { $gte: fromDay, $lte: toDay } }, { projection: { models: 1 } })
      .toArray();
    const totals = {};
    for (const row of rows) {
      for (const [model, m] of Object.entries(row.models || {})) {
        const t = (totals[model] ||= {
          requests: 0, promptTokens: 0, completionTokens: 0, costUsd: 0, errors: 0, latencyMsTotal: 0,
        });
        t.requests += m.requests || 0;
        t.promptTokens += m.promptTokens || 0;
        t.completionTokens += m.completionTokens || 0;
        t.costUsd += m.costUsd || 0;
        t.errors += m.errors || 0;
        t.latencyMsTotal += m.latencyMsTotal || 0;
      }
    }
    return totals;
  }
}

module.exports = { UsageRepository, todayUTC };
