// POST /api/admin/broadcast — send announcement (admin only, explicit confirm required).
// GET  /api/admin/broadcast — broadcast history + stats.
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/middleware/adminAuth';
import { BroadcastRepository, AdminLogRepository } from '@/lib/repositories/adminRepository';
import { UserRepository } from '@/lib/repositories/userRepository';
import { sendBroadcast } from '@/lib/analytics/broadcast';
import { escapeHtml } from '@/lib/telegram/format';

export const maxDuration = 60;

export const GET = withAdmin(async (request, { collections, url }) => {
  const page = Math.max(parseInt(url.searchParams.get('page') || '1', 10) || 1, 1);
  const repo = new BroadcastRepository(collections.broadcasts);
  const result = await repo.list({ page, perPage: 10 });
  return NextResponse.json(result);
}, { mutating: false });

export const POST = withAdmin(async (request, { adminId, collections }) => {
  const body = await request.json().catch(() => ({}));
  const { text, confirm } = body || {};

  if (typeof text !== 'string' || text.trim().length === 0) {
    return NextResponse.json({ error: 'Broadcast text is required' }, { status: 400 });
  }
  if (text.length > 4000) {
    return NextResponse.json({ error: 'Broadcast text too long (max 4000 chars)' }, { status: 400 });
  }
  // Never broadcast without explicit admin confirmation.
  if (confirm !== true) {
    return NextResponse.json(
      { error: 'Broadcast requires explicit confirmation (confirm: true) after preview' },
      { status: 400 }
    );
  }

  const usersRepo = new UserRepository(collections.users);
  const targets = await usersRepo.allActiveIds();
  if (!targets.length) {
    return NextResponse.json({ error: 'No active users to send to' }, { status: 400 });
  }

  const broadcastRepo = new BroadcastRepository(collections.broadcasts);
  const record = await broadcastRepo.create({
    adminId, text, totalTargets: targets.length, status: 'running',
  });

  try {
    const { sent, failed, failures } = await sendBroadcast({ targets, text });
    await broadcastRepo.updateStats(record._id, {
      sent, failed, status: 'completed',
    });
    await new AdminLogRepository(collections.adminLogs).log({
      adminId, action: 'broadcast_sent',
      detail: `targets=${targets.length} sent=${sent} failed=${failed}`,
    });
    return NextResponse.json({ ok: true, id: record._id, targets: targets.length, sent, failed });
  } catch (err) {
    await broadcastRepo.updateStats(record._id, { status: 'failed' });
    return NextResponse.json({ error: 'Broadcast failed', detail: String(err.message).slice(0, 200) }, { status: 500 });
  }
});
