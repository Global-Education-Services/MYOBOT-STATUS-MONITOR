import { NextRequest, NextResponse } from 'next/server';
import { NotificationEvent, RoleType } from '@prisma/client';
import { z } from 'zod';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

const createGroupSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(500).optional(),
  events: z.array(z.nativeEnum(NotificationEvent)).min(1),
  channelIds: z.array(z.string()).min(1),
  monitorIds: z.array(z.string()).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const groups = await getConvexClient().query(convexApi.operations.listNotificationGroups, {});
  return NextResponse.json({ groups });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const body = await req.json();
  const parsed = createGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
  }

  const group = (await getConvexClient().mutation(convexApi.operations.createNotificationGroup, {
    name: parsed.data.name,
    description: parsed.data.description || undefined,
    events: parsed.data.events,
    channelIds: parsed.data.channelIds,
    monitorIds: parsed.data.monitorIds,
  })) as { id: string };

  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'CREATE_NOTIFICATION_GROUP',
    resource: 'NOTIFICATION_GROUP',
    resourceId: group.id,
  });

  return NextResponse.json({ group }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  await getConvexClient().mutation(convexApi.operations.deleteNotificationGroup, { id });
  return NextResponse.json({ ok: true });
}
