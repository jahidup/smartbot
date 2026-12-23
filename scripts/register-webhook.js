#!/usr/bin/env node
/**
 * Standalone webhook registration script (never exposed as an API route).
 * Usage:
 *   node scripts/register-webhook.js            # register
 *   node scripts/register-webhook.js --info     # show current webhook info
 *   node scripts/register-webhook.js --delete   # remove webhook
 *
 * Reads APP_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET from env / .env.local
 */
const fs = require('fs');
const path = require('path');

// Minimal .env.local loader (no dotenv dependency)
(function loadEnv() {
  for (const f of ['.env.local', '.env']) {
    const p = path.join(process.cwd(), f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
})();

const APP_URL = process.env.APP_URL;
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const SECRET = process.env.TELEGRAM_WEBHOOK_SECRET;

function die(msg) {
  console.error('❌ ' + msg);
  process.exit(1);
}

async function call(method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`${method}: ${data.description}`);
  return data.result;
}

(async () => {
  if (!TOKEN) die('TELEGRAM_BOT_TOKEN is not set (.env.local or environment)');
  const mode = process.argv[2] || '';

  if (mode === '--delete') {
    await call('deleteWebhook');
    console.log('✅ Webhook deleted.');
    return;
  }

  if (mode === '--info') {
    const info = await call('getWebhookInfo');
    console.log(JSON.stringify(info, null, 2));
    return;
  }

  if (!APP_URL) die('APP_URL is not set (e.g. https://your-app.vercel.app)');
  if (!SECRET) die('TELEGRAM_WEBHOOK_SECRET is not set (generate: openssl rand -hex 32)');

  const url = `${APP_URL.replace(/\/$/, '')}/api/telegram/webhook`;
  const me = await call('getMe');
  await call('setWebhook', {
    url,
    secret_token: SECRET,
    allowed_updates: ['message', 'callback_query'],
  });
  console.log(`✅ Webhook registered for @${me.username}`);
  console.log(`   URL: ${url}`);
  console.log('   Secret token header verification is active.');
})();
