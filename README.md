# Jahid AI 🤖

A production-oriented **Telegram AI chatbot platform** with a premium admin dashboard. Built with Next.js 15 (App Router, JavaScript), MongoDB Atlas, OpenRouter and Vercel serverless functions.

Users chat with the bot in **English, Hindi or Hinglish**; admins get a dark-navy dashboard with analytics, user management, cost tracking and broadcasts.

---

## Architecture

```
Telegram ──webhook──▶ /api/telegram/webhook (Node.js runtime, maxDuration 60)
                        │  1. constant-time secret check
                        │  2. validate payload + private-chat policy
                        │  3. dedupe via unique index on processed_updates.update_id
                        │  4. durable state: received → processing → completed/failed
                        └─▶ updateHandler → commands / AI pipeline
                                │  quota (atomic) → rate limit → history window
                                │  OpenRouter (retry + exponential backoff + timeout)
                                └─▶ MongoDB (users, chats, messages, usage,
                                     processed_updates, settings, admin_logs, broadcasts)

Admin browser ──▶ /admin (dashboard) ──▶ /api/admin/* (HMAC session cookie,
                     Telegram-ID allowlist + one-time code login, CSRF check,
                     every request logged to admin_logs)
```

Key properties:

- **Serverless-friendly**: no polling, no long-running processes, no in-memory state or locks. All state lives in MongoDB.
- **Durable processing**: updates are claimed via a unique index before work starts; a failed update can be re-claimed on redelivery; stale `processing` rows are auto-recovered.
- **Ownership everywhere**: every chat/message row stores `ownerId`; every repository query filters by it.
- **Secrets**: API keys are server-side only; nothing is exposed via `NEXT_PUBLIC_*`; `.env*` files are git-ignored.

## Project structure

```
app/
  api/telegram/webhook/route.js   POST webhook (secret token, Node runtime)
  api/health/route.js             Liveness probe (no secrets)
  api/admin/session/route.js      Login (Telegram ID + one-time code via bot DM)
  api/admin/overview|users|users/[id]|conversations|
           models|usage|errors|limits|config|broadcast
  admin/page.js                   Dashboard (client app)
components/admin/                 AdminApp.jsx, sections.js, ui.js
lib/
  config/index.js                 Centralized config + model allowlist + pricing
  db/mongo.js                     Connection + all indexes
  telegram/client.js              Bot API client (fetch, 15s timeout)
  telegram/format.js              HTML escaping, 4096-safe splitting (tag re-balancing)
  telegram/updateHandler.js       Dedup → states → routing
  commands/index.js               /start /help /newchat /reset /model /usage
                                  /history /deleteaccount /admin /broadcast
  ai/openrouter.js                Retry, backoff, timeout, validation, cost est.
  repositories/                   user, chat/message, usage, update, admin/broadcast
  security/index.js               Secret check, admin allowlist, sanitization, redaction
  admin/session.js                One-time codes (DB-stored) + HMAC session cookies
  middleware/adminAuth.js         withAdmin() wrapper: authz + CSRF + audit log
  analytics/broadcast.js          Batched sending within Telegram rate limits
scripts/register-webhook.js       Standalone webhook registration (never an API route)
test/unit/                        security, format, config/session, openrouter (41)
test/integration/pipeline.test.js Real MongoDB (memory server) + mocked HTTP (16)
```

## Prerequisites

- Node.js ≥ 18.17 (tested on 24.x)
- A Telegram bot token (from [@BotFather](https://t.me/BotFather))
- An [OpenRouter](https://openrouter.ai) API key
- A [MongoDB Atlas](https://www.mongodb.com/atlas) cluster (M0 free tier works)
- A Vercel account (free tier works)

## Setup

### 1. BotFather (Telegram bot)

1. Message [@BotFather](https://t.me/BotFather) → `/newbot`
2. Choose a name (e.g. `Jahid AI`) and username (must end in `bot`)
3. Copy the **bot token** → `TELEGRAM_BOT_TOKEN`
4. Optional: `/setuserpic`, `/setdescription` for polish.
5. Send `/start` to your bot once — required for the admin login DM to reach you.

### 2. OpenRouter

1. Sign up at [openrouter.ai](https://openrouter.ai), add a few dollars of credit.
2. Create an API key → `OPENROUTER_API_KEY`.
3. Default model is `openai/gpt-4o-mini` (cheap + fast). The server-side allowlist in `lib/config/index.js` controls which models users may pick; edit the list there and/or set `OPENROUTER_MODEL_ALLOWLIST`.

### 3. MongoDB Atlas

1. Create a free M0 cluster.
2. **Database Access**: create a database user (username + password).
3. **Network Access**: allow `0.0.0.0/0` (required for Vercel serverless — connections are credential-protected).
4. Copy the SRV connection string → `MONGODB_URI` (replace `<password>`).
5. `MONGODB_DB_NAME` defaults to `jahid_ai`; indexes are created automatically on first webhook call.

### 4. Local development

```bash
npm install
cp .env.example .env.local   # fill in your values (see table below)
npm run dev                  # http://localhost:3000
```

Test the webhook locally (optional):

```bash
# in a second terminal, with a public tunnel (e.g. `npx localtunnel --port 3000`)
# set APP_URL to the tunnel URL, then:
npm run register:webhook
```

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `APP_URL` | ✅ | Public base URL, e.g. `https://your-app.vercel.app` |
| `TELEGRAM_BOT_TOKEN` | ✅ | From BotFather |
| `TELEGRAM_WEBHOOK_SECRET` | ✅ | Random string; `openssl rand -hex 32` |
| `OPENROUTER_API_KEY` | ✅ | Server-side only |
| `MONGODB_URI` | ✅ | Atlas SRV string |
| `MONGODB_DB_NAME` |  | Default `jahid_ai` |
| `ADMIN_IDS` | ✅ | Comma-separated **numeric** Telegram IDs of admins |
| `ADMIN_SESSION_SECRET` | ✅ | Long random string for session HMAC |
| `OPENROUTER_MODEL` |  | Default model (must be in allowlist) |
| `OPENROUTER_MODEL_ALLOWLIST` |  | Comma-separated subset restriction |
| `OPENROUTER_TEMPERATURE` / `OPENROUTER_MAX_TOKENS` |  | `0.7` / `1024` |
| `OPENROUTER_TIMEOUT_MS` / `OPENROUTER_MAX_RETRIES` |  | `60000` / `2` |
| `DAILY_MESSAGE_LIMIT` |  | Per-user daily quota; `50` |
| `MAX_HISTORY_MESSAGES` |  | History window sent to the model; `20` |
| `MAX_INPUT_LENGTH` |  | Max user input chars; `4000` |
| `RATE_LIMIT_PER_MINUTE` |  | Per-user per-minute limit; `10` |
| `RETENTION_DAYS` |  | Data retention hint; `180` |
| `SYSTEM_PROMPT` |  | Override the default multilingual system prompt |

> Get your numeric Telegram ID: message [@userinfobot](https://t.me/userinfobot).

## Deployment (GitHub → Vercel)

```bash
git init && git add . && git commit -m "Jahid AI"
git remote add origin https://github.com/<you>/jahid-ai.git
git push -u origin main
```

1. In Vercel: **Add New → Project → Import** your repo (framework auto-detected).
2. Add all environment variables (Production + Preview) — see table above.
3. Deploy. Note the production URL.
4. Set `APP_URL` to the production URL (and redeploy, or set it correctly the first time).
5. Register the webhook from your machine:

```bash
npm run register:webhook          # uses .env.local: APP_URL, token, secret
npm run register:webhook -- --info   # verify registration
```

6. Open `https://your-app.vercel.app/api/health` → `{"ok":true,...}`
7. Send `/start` to your bot on Telegram 🎉

### Admin dashboard

1. Open `https://your-app.vercel.app/admin`
2. Enter your numeric Telegram ID → the bot DMs you a 6-digit one-time code (valid 10 min)
3. Enter the code → signed HttpOnly session (12 h)

Sections: Overview (users/messages/tokens/cost + charts) · Users (+ detail, block/unblock) · Conversations · Model usage · Tokens & estimated cost · Error logs · Rate limits · Configuration · Broadcast (preview → explicit confirm → batched send with stats).

## Webhook verification

Telegram sends `X-Telegram-Bot-Api-Secret-Token` on every call; the handler compares it in **constant time** and returns 401 otherwise. Registration itself is only possible via the local script (the route rejects GET).

## Testing

```bash
npm test        # 57 tests: 41 unit + 16 integration
npm run lint    # ESLint (next/core-web-vitals)
npm run build   # production build
```

Integration tests run a real MongoDB (in-memory `mongod` via `mongodb-memory-server`) and mock the Telegram + OpenRouter HTTP APIs. Covered: duplicate webhook delivery, quota enforcement + UTC reset, quota refund on AI failure, OpenRouter timeout/4xx/429 handling, MongoDB failure resilience, user data isolation, admin login-code flow (one-time use), long (>4096) responses, history window, unsupported media, private-chat policy, `/newchat` independence.

## Cost control

- `DAILY_MESSAGE_LIMIT` caps per-user spend; quota is atomic (no race) and UTC-daily.
- `MAX_HISTORY_MESSAGES` bounds prompt size per request.
- `OPENROUTER_MAX_TOKENS` caps each response.
- The dashboard's cost figures are **estimates** from allowlist list-pricing (`$input/1M + $output/1M × tokens`), clearly labelled — not billing data.
- Prefer `openai/gpt-4o-mini` / `google/gemini-2.0-flash-001` for cost; restrict via `OPENROUTER_MODEL_ALLOWLIST`.

## Security notes

- Authorization uses **numeric Telegram IDs only** — usernames are never trusted.
- Admin login codes are single-use, DB-stored, 10-minute TTL; sessions are HMAC-signed, HttpOnly, SameSite=Lax, Secure (on HTTPS), with same-origin CSRF checks on mutations.
- Every admin API call is authorized independently and written to `admin_logs`.
- User input is length-capped and HTML-escaped before being sent to Telegram; AI replies are split into individually valid ≤4096-char HTML chunks.
- Logs pass through `redactSecrets()` (API keys, bot tokens, Mongo URIs).
- Account deletion (`/deleteaccount`) removes the user's profile, chats, messages and usage rows.
- Photos/voice/video are architecturally supported as future extension points but currently answered with a graceful "text only" message.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Bot doesn't reply | `npm run register:webhook -- --info` — check URL matches `APP_URL/api/telegram/webhook`; check Vercel logs |
| Webhook 401s | `TELEGRAM_WEBHOOK_SECRET` differs between the script and Vercel env |
| Admin code never arrives | You must `/start` the bot first; the bot cannot DM users who never started it |
| `MongoServerSelectionError` | Atlas Network Access must include `0.0.0.0/0` for Vercel; check password in `MONGODB_URI` |
| "AI service authentication failed" | Wrong `OPENROUTER_API_KEY` |
| "out of credits" | Top up OpenRouter |
| Model unavailable | Model removed upstream — pick another via `/model`, or update the allowlist |
| Timeouts on long answers | Lower `OPENROUTER_MAX_TOKENS` or raise `OPENROUTER_TIMEOUT_MS` (Vercel max is 60s on most plans) |
