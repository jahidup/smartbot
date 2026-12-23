// GET /api/admin/usage — token consumption + estimated cost (daily series).
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/middleware/adminAuth';
import { UsageRepository } from '@/lib/repositories/usageRepository';

export const GET = withAdmin(async (request, { collections, url }) => {
  const days = Math.min(parseInt(url.searchParams.get('days') || '30', 10) || 30, 365);
  const sinceDay = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const todayDay = new Date().toISOString().slice(0, 10);

  const usageRepo = new UsageRepository(collections.usage);
  const [daily, models] = await Promise.all([
    usageRepo.dailyAggregate(sinceDay, todayDay),
    usageRepo.modelAggregate(sinceDay, todayDay),
  ]);

  const totalPrompt = Object.values(models).reduce((a, m) => a + m.promptTokens, 0);
  const totalCompletion = Object.values(models).reduce((a, m) => a + m.completionTokens, 0);
  const totalCost = Object.values(models).reduce((a, m) => a + m.costUsd, 0);

  return NextResponse.json({
    days,
    daily: daily.map((d) => ({ day: d._id, messages: d.messages, errors: d.errors, activeUsers: d.users })),
    tokens: { prompt: totalPrompt, completion: totalCompletion, total: totalPrompt + totalCompletion },
    // Pricing uses published OpenRouter list prices; actual billing may differ.
    estimatedCostUsd: Number(totalCost.toFixed(4)),
    costNote: 'Estimated from allowlist list-pricing, not billing data.',
  });
}, { mutating: false });
