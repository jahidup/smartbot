// GET /api/admin/errors — failed updates + API error stats.
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/middleware/adminAuth';

export const GET = withAdmin(async (request, { collections, url }) => {
  const page = Math.max(parseInt(url.searchParams.get('page') || '1', 10) || 1, 1);
  const perPage = Math.min(Math.max(parseInt(url.searchParams.get('perPage') || '20', 10) || 20, 1), 100);

  const total = await collections.processedUpdates.countDocuments({ state: 'failed' });
  const items = await collections.processedUpdates
    .find({ state: 'failed' })
    .sort({ updatedAt: -1 })
    .skip((page - 1) * perPage)
    .limit(perPage)
    .toArray();

  const sinceDay = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const usageRows = await collections.usage
    .find({ day: { $gte: sinceDay } }, { projection: { models: 1, errors: 1, day: 1 } })
    .toArray();
  let apiErrors = 0;
  const byModel = {};
  for (const row of usageRows) {
    for (const [model, m] of Object.entries(row.models || {})) {
      apiErrors += m.errors || 0;
      byModel[model] = (byModel[model] || 0) + (m.errors || 0);
    }
  }

  return NextResponse.json({
    total,
    page,
    perPage,
    apiErrors,
    errorsByModel: byModel,
    items: items.map((i) => ({
      updateId: i.updateId, error: i.error || '', updatedAt: i.updatedAt,
    })),
  });
}, { mutating: false });
