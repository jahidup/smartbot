// Minimal Telegram Bot API client (webhook-friendly, fetch based).
const { config } = require('../config');
const { splitMessage } = require('./format');

class TelegramError extends Error {
  constructor(message, code, retryable) {
    super(message);
    this.name = 'TelegramError';
    this.code = code;
    this.retryable = !!retryable;
  }
}

async function callApi(method, payload) {
  if (!config.telegram.botToken) {
    throw new TelegramError('TELEGRAM_BOT_TOKEN is not configured', 'CONFIG_MISSING', false);
  }
  const url = `${config.telegram.apiBase}/bot${config.telegram.botToken}/${method}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const desc = data.description || `HTTP ${res.status}`;
      // 429 and 5xx are transient; 4xx (bad request etc.) are not.
      const retryable = res.status === 429 || res.status >= 500;
      throw new TelegramError(`Telegram ${method} failed: ${desc}`, res.status, retryable);
    }
    return data.result;
  } catch (err) {
    if (err instanceof TelegramError) throw err;
    if (err.name === 'AbortError') {
      throw new TelegramError(`Telegram ${method} timed out`, 'TIMEOUT', true);
    }
    throw new TelegramError(`Telegram ${method} network error: ${err.message}`, 'NETWORK', true);
  } finally {
    clearTimeout(timer);
  }
}

/** Send a text message, safely split for the 4096 limit. Uses HTML parse mode. */
async function sendMessage(chatId, text, extra = {}) {
  const chunks = splitMessage(text, config.telegram.maxMessageLength);
  const results = [];
  for (let i = 0; i < chunks.length; i++) {
    const res = await callApi('sendMessage', {
      chat_id: chatId,
      text: chunks[i],
      parse_mode: 'HTML',
      ...extra,
    });
    results.push(res);
  }
  return results;
}

async function sendChatAction(chatId, action = 'typing') {
  return callApi('sendChatAction', { chat_id: chatId, action });
}

async function answerCallbackQuery(callbackQueryId, text) {
  return callApi('answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    ...(text ? { text: text.slice(0, 200) } : {}),
  });
}

async function setWebhook(url, secretToken) {
  return callApi('setWebhook', {
    url,
    secret_token: secretToken,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: false,
  });
}

async function deleteWebhook() {
  return callApi('deleteWebhook', {});
}

async function getWebhookInfo() {
  return callApi('getWebhookInfo', {});
}

async function getMe() {
  return callApi('getMe', {});
}

module.exports = {
  callApi,
  sendMessage,
  sendChatAction,
  answerCallbackQuery,
  setWebhook,
  deleteWebhook,
  getWebhookInfo,
  getMe,
  TelegramError,
};
