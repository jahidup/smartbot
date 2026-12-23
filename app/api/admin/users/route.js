// GET /api/admin/users — paginated, searchable user list.
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/middleware/adminAuth';
import { UserRepository } from '@/lib/repositories/userRepository';

export const GET = withAdmin(async (request, { collections, url }) => {
  const page = Math.max(parseInt(url.searchParams.get('page') || '1', 10) || 1, 1);
  const perPage = Math.min(Math.max(parseInt(url.searchParams.get('perPage') || '20', 10) || 20, 1), 100);
  const search = (url.searchParams.get('search') || '').slice(0, 64);
  const status = (url.searchParams.get('status') || '').slice(0, 20);

  const repo = new UserRepository(collections.users);
  const result = await repo.list({ page, perPage, search, status });
  return NextResponse.json({
    ...result,
    items: result.items.map((u) => ({
      telegramId: u.telegramId,
      username: u.username,
      name: u.name,
      status: u.status,
      selectedModel: u.selectedModel,
      registeredAt: u.registeredAt,
      lastSeenAt: u.lastSeenAt,
    })),
  });
}, { mutating: false });
