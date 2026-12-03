import { NextRequest, NextResponse } from 'next/server';
import { RoleType } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [RoleType.ADMIN]);
  if ('error' in auth) return auth.error;

  const logs = await getConvexClient().query(convexApi.operations.listAuditLogs, {});
  return NextResponse.json({ logs });
}
