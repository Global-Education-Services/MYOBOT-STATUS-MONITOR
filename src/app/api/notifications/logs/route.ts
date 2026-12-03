import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const logs = await getConvexClient().query(convexApi.operations.listNotificationLogs, {});
  return NextResponse.json({ logs });
}
