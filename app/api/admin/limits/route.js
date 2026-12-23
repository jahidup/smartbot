// GET /api/admin/limits — rate limits + quotas view and per-user usage today.
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/middleware/adminAuth';
import { config } from '@/lib/config';
import { todayUTC } from '@/lib/repositories/usageRepository';

export const GET = withAdmin(async (request, { collections, url }) => {
  const page = Math.max(parseInt(url.searchParams.get('page') || '1', 10) || 1, 1);
  const perPage = Math.min(Math.max(parseInt(url.searchParams.get('perPage') || '20', 10) || 20, 1), 100);
  const day = todayUTC();

  const query = { day, ownerId: { $not: /^rl:/ } };
  const total = await collections.usage.countDocuments(query);
  const items = await collections.usage
    .find(query)
    .sort({ count: -1 })
    .skip((page - 1) * perPage)
    .limit(perPage)
    .toArray();

  return NextResponse.json({
    config: {
      dailyMessageLimit: config.limits.dailyMessageLimit,
      rateLimitPerMinute: config.limits.perUserRateLimitPerMinute,
      maxInputLength: config.limits.maxInputLength,
      maxHistoryMessages: config.limits.maxHistoryMessages,
      retentionDays: config.limits.retentionDays,
      openrouterTimeoutMs: config.openrouter.timeoutMs,
      openrouterMaxRetries: config.openrouter.maxRetries,
    },
    day,
    total,
    page,
    perPage,
    items: items.map((i) => ({
      ownerId: i.ownerId,
      used: i.count,
      overLimit: i.count > config.limits.dailyMessageLimit,
    })),
  });
}, { mutating: false });
