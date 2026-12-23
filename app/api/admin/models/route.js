// GET /api/admin/models — model usage analytics (tokens, requests, errors, latency).
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/middleware/adminAuth';
import { UsageRepository } from '@/lib/repositories/usageRepository';
import { config } from '@/lib/config';

export const GET = withAdmin(async (request, { collections, url }) => {
  const days = Math.min(parseInt(url.searchParams.get('days') || '30', 10) || 30, 365);
  const sinceDay = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const todayDay = new Date().toISOString().slice(0, 10);

  const usageRepo = new UsageRepository(collections.usage);
  const totals = await usageRepo.modelAggregate(sinceDay, todayDay);

  const rows = Object.entries(totals).map(([model, m]) => ({
    model,
    label: config.openrouter.allowlist.find((x) => x.id === model)?.label || model,
    requests: m.requests,
    promptTokens: m.promptTokens,
    completionTokens: m.completionTokens,
    totalTokens: m.promptTokens + m.completionTokens,
    errors: m.errors,
    avgLatencyMs: m.requests ? Math.round(m.latencyMsTotal / m.requests) : 0,
    estimatedCostUsd: Number(m.costUsd.toFixed(4)),
  }));
  rows.sort((a, b) => b.requests - a.requests);
  return NextResponse.json({ days, models: rows });
}, { mutating: false });
