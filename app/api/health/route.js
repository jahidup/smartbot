// GET /api/health — liveness probe without exposing secrets.
import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'jahid-ai',
    time: new Date().toISOString(),
  });
}
