// Centralized configuration for Jahid AI.
// All secrets come from environment variables; never hardcoded.

const toInt = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const parseAdminIds = (raw) =>
  (raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

// Server-side model allowlist. Model IDs are validated against this list;
// availability is ultimately decided by OpenRouter at request time.
const DEFAULT_MODEL_ALLOWLIST = [
  {
    id: 'openai/gpt-4o-mini',
    label: 'GPT-4o mini',
    description: 'Fast & economical, great default (OpenAI)',
    inputPer1M: 0.15,
    outputPer1M: 0.6,
  },
  {
    id: 'openai/gpt-4o',
    label: 'GPT-4o',
    description: 'High quality multimodal model (OpenAI)',
    inputPer1M: 2.5,
    outputPer1M: 10,
  },
  {
    id: 'anthropic/claude-3.5-sonnet',
    label: 'Claude 3.5 Sonnet',
    description: 'Balanced quality and speed (Anthropic)',
    inputPer1M: 3,
    outputPer1M: 15,
  },
  {
    id: 'google/gemini-2.0-flash-001',
    label: 'Gemini 2.0 Flash',
    description: 'Very fast multimodal model (Google)',
    inputPer1M: 0.1,
    outputPer1M: 0.4,
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct',
    label: 'Llama 3.3 70B',
    description: 'Strong open-weights model (Meta)',
    inputPer1M: 0.12,
    outputPer1M: 0.3,
  },
];

// Optional env override: OPENROUTER_MODEL_ALLOWLIST="id1,id2" restricts the list.
const parseAllowlistOverride = (raw) => {
  if (!raw) return null;
  const ids = raw.split(',').map((s) => s.trim()).filter(Boolean);
  return DEFAULT_MODEL_ALLOWLIST.filter((m) => ids.includes(m.id));
};

const allowlist = parseAllowlistOverride(process.env.OPENROUTER_MODEL_ALLOWLIST) || DEFAULT_MODEL_ALLOWLIST;

const config = {
  appName: 'Jahid AI',
  appUrl: process.env.APP_URL || '',
  env: process.env.NODE_ENV || 'development',

  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN || '',
    webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET || '',
    apiBase: 'https://api.telegram.org',
    maxMessageLength: 4096,
    broadcastBatchSize: 25, // Telegram global limit ~30 msg/sec
    broadcastBatchDelayMs: 1100,
  },

  openrouter: {
    apiKey: process.env.OPENROUTER_API_KEY || '',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini',
    allowlist,
    temperature: parseFloat(process.env.OPENROUTER_TEMPERATURE || '0.7'),
    maxTokens: toInt(process.env.OPENROUTER_MAX_TOKENS, 1024),
    timeoutMs: toInt(process.env.OPENROUTER_TIMEOUT_MS, 60000),
    maxRetries: toInt(process.env.OPENROUTER_MAX_RETRIES, 2),
  },

  mongo: {
    uri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
    dbName: process.env.MONGODB_DB_NAME || 'jahid_ai',
  },

  admin: {
    ids: parseAdminIds(process.env.ADMIN_IDS), // numeric Telegram IDs as strings
  },

  limits: {
    dailyMessageLimit: toInt(process.env.DAILY_MESSAGE_LIMIT, 50),
    maxHistoryMessages: toInt(process.env.MAX_HISTORY_MESSAGES, 20),
    maxInputLength: toInt(process.env.MAX_INPUT_LENGTH, 4000),
    perUserRateLimitPerMinute: toInt(process.env.RATE_LIMIT_PER_MINUTE, 10),
    maxPhotoBytes: toInt(process.env.MAX_PHOTO_BYTES, 5 * 1024 * 1024),
    retentionDays: toInt(process.env.RETENTION_DAYS, 180),
  },

  systemPrompt:
    process.env.SYSTEM_PROMPT ||
    'You are Jahid AI, a helpful, friendly assistant inside Telegram. ' +
    'Reply in the same language the user writes in - English, Hindi or Hinglish ' +
    '(Roman Hindi). Be concise, clear and useful. Format answers for Telegram: ' +
    'short paragraphs, minimal decoration.',

  session: {
    cookieName: 'jahid_admin_session',
    ttlMs: 1000 * 60 * 60 * 12, // 12 hours
    secret: process.env.ADMIN_SESSION_SECRET || '',
  },
};

/** True when a model id is in the server-side allowlist. */
function isAllowedModel(modelId) {
  return allowlist.some((m) => m.id === modelId);
}

/** Resolve the effective default model (allowlisted or first entry). */
function defaultModel() {
  if (isAllowedModel(config.openrouter.defaultModel)) return config.openrouter.defaultModel;
  return allowlist[0].id;
}

module.exports = { config, isAllowedModel, defaultModel };
