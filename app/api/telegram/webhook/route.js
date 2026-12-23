// POST /api/telegram/webhook — Telegram updates entry point.
// Next.js 15 App Router route handler with Node.js runtime.
const { NextResponse } = require('next/server');
const { verifyWebhookSecret } = require('@/lib/security');
const { processUpdate } = require('@/lib/telegram/updateHandler');
const { redactSecrets } = require('@/lib/security');

// Vercel: allow enough time for AI generation + retries.
export const maxDuration = 60;

export async function POST(request) {
  const secret = request.headers.get('x-telegram-bot-api-secret-token');

  if (!verifyWebhookSecret(secret)) {
    console.warn('[webhook] rejected: invalid or missing secret token');
    return NextResponse.json({ ok: true }, { status: 401 });
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return NextResponse.json({ ok: true }, { status: 400 });
  }

  try {
    const result = await processUpdate(update);
    // Always 200 on handled/duplicate updates so Telegram stops retrying them.
    // Failures are durably recorded (state=failed) and can be retried.
    return NextResponse.json({ ok: true, ...(result || {}) });
  } catch (err) {
    // processUpdate should not throw, but never leak internals.
    console.error('[webhook] fatal:', redactSecrets(err?.message || 'unknown'));
    return NextResponse.json({ ok: true }, { status: 200 });
  }
}

export async function GET() {
  // Webhook registration is done via the standalone script, never via GET.
  return NextResponse.json({ ok: true, error: 'method not allowed' }, { status: 405 });
}
