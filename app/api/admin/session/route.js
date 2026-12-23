// POST /api/admin/session — admin login via Telegram ID + one-time code.
// GET  /api/admin/session — check current session.
import { NextResponse } from 'next/server';
import { getCollections } from '@/lib/db/mongo';
import { isAdminTelegramId } from '@/lib/security';
import {
  issueLoginCode,
  consumeLoginCode,
  createSessionToken,
  verifySessionToken,
} from '@/lib/admin/session';
import telegram from '@/lib/telegram/client';
import { config } from '@/lib/config';

const cookie = (token, maxAge) =>
  `jahid_admin_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${
    config.appUrl.startsWith('https') ? '; Secure' : ''
  }; Max-Age=${maxAge}`;

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const { telegramId, code } = body || {};
  const tid = String(telegramId || '').trim();

  if (!/^\d{1,16}$/.test(tid)) {
    return NextResponse.json({ error: 'Telegram ID must be numeric' }, { status: 400 });
  }
  if (!isAdminTelegramId(tid)) {
    // Same response as wrong code — do not reveal allowlist membership.
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
  }

  const collections = await getCollections();

  // Step 1: no code yet → send one-time code via Telegram bot DM.
  if (!code) {
    const loginCode = await issueLoginCode(collections, tid);
    try {
      await telegram.sendMessage(
        tid,
        `🛡 <b>Jahid AI Admin Login</b>\n\nYour one-time login code:\n\n<code>${loginCode}</code>\n\nValid for 10 minutes. Agar aapne ye request nahi kiya, is message ko ignore karein.`
      );
    } catch (err) {
      console.error('[admin-session] failed to send code:', err.message);
      return NextResponse.json(
        { error: 'Could not send login code. Have you started a chat with the bot?' },
        { status: 502 }
      );
    }
    return NextResponse.json({ step: 'code_sent' });
  }

  // Step 2: verify + consume the code → issue session cookie.
  const ok = await consumeLoginCode(collections, tid, String(code).trim());
  if (!ok) {
    return NextResponse.json({ error: 'Invalid or expired code' }, { status: 401 });
  }
  const token = createSessionToken(tid);
  const res = NextResponse.json({ ok: true, adminId: tid });
  res.headers.set('Set-Cookie', cookie(token, Math.floor(config.session.ttlMs / 1000)));
  return res;
}

export async function GET(request) {
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader.match(/(?:^|;\s*)jahid_admin_session=([^;]+)/);
  const adminId = verifySessionToken(match ? decodeURIComponent(match[1]) : null);
  if (!adminId) return NextResponse.json({ authenticated: false }, { status: 401 });
  return NextResponse.json({ authenticated: true, adminId });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.headers.set('Set-Cookie', cookie('', 0));
  return res;
}
