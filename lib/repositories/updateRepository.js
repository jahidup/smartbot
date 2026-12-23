// processed_updates: durable dedup + processing states (received/processing/completed/failed).
// Relies on the unique index on updateId. No in-memory state.

class UpdateRepository {
  constructor(processedUpdates) {
    this.processedUpdates = processedUpdates;
  }

  /**
   * Attempt to claim an update. Returns true if this invocation is the first
   * to see updateId (claim created or a prior failed attempt is eligible for retry).
   */
  async claimUpdate(updateId) {
    const now = new Date();
    try {
      await this.processedUpdates.insertOne({
        updateId: Number(updateId),
        state: 'processing',
        createdAt: now,
        updatedAt: now,
      });
      return { claimed: true, retry: false };
    } catch (err) {
      if (err && err.code === 11000) {
        // Duplicate: either still processing/completed, or a prior failure we may retry.
        const existing = await this.processedUpdates.findOne({ updateId: Number(updateId) });
        if (!existing) return { claimed: false, retry: false };
        if (existing.state === 'failed') {
          const res = await this.processedUpdates.findOneAndUpdate(
            { updateId: Number(updateId), state: 'failed' },
            { $set: { state: 'processing', updatedAt: new Date() } }
          );
          return { claimed: !!res, retry: true };
        }
        return { claimed: false, retry: false };
      }
      throw err;
    }
  }

  async markCompleted(updateId) {
    await this.processedUpdates.updateOne(
      { updateId: Number(updateId) },
      { $set: { state: 'completed', updatedAt: new Date() } }
    );
  }

  async markFailed(updateId, error) {
    await this.processedUpdates.updateOne(
      { updateId: Number(updateId) },
      {
        $set: {
          state: 'failed',
          updatedAt: new Date(),
          error: String(error || 'unknown error').slice(0, 500),
        },
      }
    );
  }

  /** Recovery: requeue updates stuck in 'processing' older than staleness window. */
  async recoverStale(stalenessMs = 5 * 60 * 1000) {
    const cutoff = new Date(Date.now() - stalenessMs);
    const res = await this.processedUpdates.updateMany(
      { state: 'processing', updatedAt: { $lt: cutoff } },
      { $set: { state: 'failed', updatedAt: new Date(), error: 'stale processing recovered' } }
    );
    return res.modifiedCount;
  }
}

module.exports = { UpdateRepository };
