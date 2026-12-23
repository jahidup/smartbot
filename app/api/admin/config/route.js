// GET /api/admin/config — effective (non-secret) configuration for the dashboard.
import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/middleware/adminAuth';
import { config, defaultModel } from '@/lib/config';

export const GET = withAdmin(async () => {
  const telegramConfigured = !!config.telegram.botToken;
  const openrouterConfigured = !!config.openrouter.apiKey;
  const webhookSecretConfigured = !!config.telegram.webhookSecret;
  const mongoConfigured = !!process.env.MONGODB_URI;
  const adminCount = config.admin.ids.length;

  return NextResponse.json({
    appName: config.appName,
    appUrl: config.appUrl || '(not set)',
    environment: config.env,
    checks: { telegramConfigured, openrouterConfigured, webhookSecretConfigured, mongoConfigured },
    adminCount,
    defaultModel: defaultModel(),
    models: config.openrouter.allowlist.map((m) => ({
      id: m.id, label: m.label, description: m.description,
      inputPer1M: m.inputPer1M, outputPer1M: m.outputPer1M,
    })),
    limits: {
      dailyMessageLimit: config.limits.dailyMessageLimit,
      rateLimitPerMinute: config.limits.perUserRateLimitPerMinute,
      maxInputLength: config.limits.maxInputLength,
      maxHistoryMessages: config.limits.maxHistoryMessages,
      retentionDays: config.limits.retentionDays,
    },
    ai: {
      temperature: config.openrouter.temperature,
      maxTokens: config.openrouter.maxTokens,
      timeoutMs: config.openrouter.timeoutMs,
      maxRetries: config.openrouter.maxRetries,
    },
  });
}, { mutating: false });
