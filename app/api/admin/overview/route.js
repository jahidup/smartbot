// GET /api/admin/overview — dashboard overview metrics.
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/middleware/adminAuth';
import { UsageRepository } from '@/lib/repositories/usageRepository';
import { UserRepository } from '@/lib/repositories/userRepository';
import { MessageRepository, ChatRepository } from '@/lib/repositories/chatRepository';

export const GET = withAdmin(async (request, { collections, url }) => {
  const days = Math.min(parseInt(url.searchParams.get('days') || '30', 10) || 30, 90);
  const since = new Date(Date.now() - days * 24 * 3600 * 1000);
  const sinceDay = since.toISOString().slice(0, 10);
  const todayDay = new Date().toISOString().slice(0, 10);

  const usageRepo = new UsageRepository(collections.usage);
  const usersRepo = new UserRepository(collections.users);
  const msgsRepo = new MessageRepository(collections.messages);
  const chatsRepo = new ChatRepository(collections.chats);

  const day24 = new Date(Date.now() - 24 * 3600 * 1000);
  const [totalUsers, activeToday, totalMessages, totalChats, daily, models] = await Promise.all([
    usersRepo.countAll(),
    usersRepo.activeSince(day24),
    msgsRepo.countAll(),
    chatsRepo.chats.countDocuments({}),
    usageRepo.dailyAggregate(sinceDay, todayDay),
    usageRepo.modelAggregate(sinceDay, todayDay),
  ]);

  const totalTokens = Object.values(models).reduce(
    (acc, m) => acc + m.promptTokens + m.completionTokens, 0
  );
  const totalCost = Object.values(models).reduce((acc, m) => acc + m.costUsd, 0);

  return NextResponse.json({
    totalUsers,
    activeToday,
    totalMessages,
    totalChats,
    totalTokens,
    estimatedCostUsd: Number(totalCost.toFixed(4)),
    daily: daily.map((d) => ({ day: d._id, messages: d.messages, errors: d.errors, users: d.users })),
    models,
  });
}, { mutating: false });
