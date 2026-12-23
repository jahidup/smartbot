// Jest setupFiles: runs before any test module (and before lib/config loads).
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
process.env.APP_URL = 'https://jahid-test.example.com';
