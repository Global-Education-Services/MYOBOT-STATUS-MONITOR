import { NextRequest, NextResponse } from 'next/server';
import { RoleType } from '@prisma/client';
import { z } from 'zod';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

const createMaintenanceSchema = z.object({
  title: z.string().min(2).max(160),
  description: z.string().max(1000).optional(),
  startTime: z.string().datetime(),
  endTime: z.string().datetime(),
  isRecurring: z.boolean().default(false),
  recurrenceRule: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']).nullable().optional(),
  suppressAlerts: z.boolean().default(true),
  monitorIds: z.array(z.string()).min(1),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const windows = await getConvexClient().query(convexApi.operations.listMaintenance, {});
  return NextResponse.json({ windows });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const body = await req.json();
  const parsed = createMaintenanceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
  }

  const start = new Date(parsed.data.startTime).getTime();
  const end = new Date(parsed.data.endTime).getTime();
  if (end <= start) {
    return NextResponse.json({ error: 'End time must be after start time' }, { status: 400 });
  }

  const window = (await getConvexClient().mutation(convexApi.operations.createMaintenance, {
    title: parsed.data.title,
    description: parsed.data.description || undefined,
    startTime: start,
    endTime: end,
    isRecurring: parsed.data.isRecurring,
    recurrenceRule: parsed.data.isRecurring ? parsed.data.recurrenceRule || 'WEEKLY' : undefined,
    suppressAlerts: parsed.data.suppressAlerts,
    monitorIds: parsed.data.monitorIds,
  })) as { id: string };

  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'CREATE_MAINTENANCE',
    resource: 'MAINTENANCE_WINDOW',
    resourceId: window.id,
  });

  return NextResponse.json({ window }, { status: 201 });
}
