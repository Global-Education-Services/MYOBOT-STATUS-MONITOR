import { NextRequest, NextResponse } from 'next/server';
import { RoleType } from '@prisma/client';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [RoleType.ADMIN]);
  if ('error' in auth) return auth.error;

  const settings = await getConvexClient().query(convexApi.operations.listSettings, {});
  return NextResponse.json({ settings });
}

export async function PUT(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN]);
  if ('error' in auth) return auth.error;

  const body = (await req.json()) as { key?: string; value?: unknown; description?: string };
  if (!body.key) {
    return NextResponse.json({ error: 'key is required' }, { status: 400 });
  }

  const setting = await getConvexClient().mutation(convexApi.operations.upsertSetting, {
    key: body.key,
    value: body.value ?? {},
    description: body.description || undefined,
  });

  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'UPDATE_SETTING',
    resource: 'APPLICATION_SETTING',
    resourceId: body.key,
  });

  return NextResponse.json({ setting });
}
