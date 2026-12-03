import { NextRequest, NextResponse } from 'next/server';
import { IncidentSeverity, RoleType } from '@prisma/client';
import { z } from 'zod';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

const createIncidentSchema = z.object({
  monitorId: z.string().min(1),
  title: z.string().min(2).max(200),
  severity: z.nativeEnum(IncidentSeverity).default(IncidentSeverity.MAJOR),
  cause: z.string().max(1000).optional(),
  message: z.string().min(1).max(2000),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const incidents = await getConvexClient().query(convexApi.operations.listIncidents, {});
  return NextResponse.json({ incidents });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const body = await req.json();
  const parsed = createIncidentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
  }

  const incident = (await getConvexClient().mutation(convexApi.operations.createIncidentIfNoneOpen, {
    monitorId: parsed.data.monitorId,
    title: parsed.data.title,
    severity: parsed.data.severity,
    cause: parsed.data.cause || undefined,
    message: parsed.data.message,
    userName: auth.session.name,
  })) as { id: string };

  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'CREATE_INCIDENT',
    resource: 'INCIDENT',
    resourceId: incident.id,
  });

  return NextResponse.json({ incident }, { status: 201 });
}
