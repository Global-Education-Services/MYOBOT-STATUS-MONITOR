import { NextResponse } from 'next/server';
import { convexApi, getConvexClient } from '@/lib/convex-client';

export async function GET() {
  try {
    await getConvexClient().query(convexApi.monitors.list, {});
    return NextResponse.json({
      status: 'ok',
      backend: 'convex',
      service: 'myobot-status-monitor',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: 'error',
        backend: 'convex',
        error: err instanceof Error ? err.message : 'Convex unreachable',
      },
      { status: 503 }
    );
  }
}
