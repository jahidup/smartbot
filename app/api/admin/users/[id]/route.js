// GET /api/admin/users/[id] — user detail; PATCH — block/unblock.
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/middleware/adminAuth';
import { UserRepository } from '@/lib/repositories/userRepository';
import { ChatRepository } from '@/lib/repositories/chatRepository';
import { UsageRepository, todayUTC } from '@/lib/repositories/usageRepository';

export const GET = withAdmin(async (request, { collections, url }) => {
  const tid = url.pathname.split('/').pop();
  const usersRepo = new UserRepository(collections.users);
  const user = await usersRepo.getByTelegramId(tid);
  if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });

  const chatsRepo = new ChatRepository(collections.chats);
  const usageRepo = new UsageRepository(collections.usage);
  const chats = await chatsRepo.listForOwner(user.telegramId, 20);

  // Aggregate this user's recent usage (last 30 days).
  const sinceDay = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const rows = await collections.usage
    .find({ ownerId: user.telegramId, day: { $gte: sinceDay } })
    .sort({ day: -1 })
    .limit(30)
    .toArray();

  return NextResponse.json({
    user: {
      telegramId: user.telegramId,
      username: user.username,
      name: user.name,
      status: user.status,
      selectedModel: user.selectedModel,
      registeredAt: user.registeredAt,
      lastSeenAt: user.lastSeenAt,
    },
    chats: chats.map((c) => ({
      id: c._id, title: c.title, messageCount: c.messageCount,
      createdAt: c.createdAt, updatedAt: c.updatedAt,
    })),
    usageDays: rows.map((r) => ({ day: r.day, count: r.count, models: r.models || {} })),
  });
}, { mutating: false });

export const PATCH = withAdmin(async (request, { collections, url }) => {
  const tid = url.pathname.split('/').pop();
  const body = await request.json().catch(() => ({}));
  const status = body.status;
  if (!['active', 'blocked'].includes(status)) {
    return NextResponse.json({ error: 'status must be active or blocked' }, { status: 400 });
  }
  const usersRepo = new UserRepository(collections.users);
  const user = await usersRepo.getByTelegramId(tid);
  if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });
  await usersRepo.setStatus(tid, status);
  return NextResponse.json({ ok: true, status });
});
