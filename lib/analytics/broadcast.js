// Broadcast service: batched delivery with Telegram rate limits + retry + stats.
const { config } = require('../config');
const telegram = require('../telegram/client');
const { splitMessage } = require('../telegram/format');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Send a broadcast to a list of Telegram IDs.
 * Batches (default 25 msg / ~1.1s) to respect Telegram's ~30 msg/sec global limit.
 * Retries transient failures once per batch with backoff.
 * Returns { sent, failed, failures: [{ telegramId, error }] }.
 */
async function sendBroadcast({ targets, text, parseMode = 'HTML', onProgress = null }) {
  const chunks = splitMessage(text, config.telegram.maxMessageLength);
  let sent = 0;
  let failed = 0;
  const failures = [];

  for (let i = 0; i < targets.length; i += config.telegram.broadcastBatchSize) {
    const batch = targets.slice(i, i + config.telegram.broadcastBatchSize);
    await Promise.all(
      batch.map(async (tid) => {
        try {
          for (const chunk of chunks) {
            await telegram.callApi('sendMessage', {
              chat_id: tid,
              text: chunk,
              parse_mode: parseMode,
              disable_web_page_preview: true,
            });
          }
          sent++;
        } catch (err) {
          // One retry for transient errors
          if (err.retryable) {
            await sleep(1000);
            try {
              for (const chunk of chunks) {
                await telegram.callApi('sendMessage', {
                  chat_id: tid, text: chunk, parse_mode: parseMode, disable_web_page_preview: true,
                });
              }
              sent++;
              return;
            } catch (err2) {
              err = err2;
            }
          }
          failed++;
          failures.push({ telegramId: tid, error: String(err.message).slice(0, 200) });
        }
      })
    );
    if (onProgress) onProgress({ sent, failed, total: targets.length });
    if (i + config.telegram.broadcastBatchSize < targets.length) {
      await sleep(config.telegram.broadcastBatchDelayMs);
    }
  }

  return { sent, failed, failures };
}

module.exports = { sendBroadcast };
