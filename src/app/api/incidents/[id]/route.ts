import { NextRequest, NextResponse } from 'next/server';
import { IncidentStatus, RoleType } from '@prisma/client';
import { z } from 'zod';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

const updateIncidentSchema = z.object({
  status: z.nativeEnum(IncidentStatus),
  message: z.string().min(1).max(2000),
  isAcknowledged: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const body = await req.json();
  const parsed = updateIncidentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
  }

  const incident = await getConvexClient().mutation(convexApi.operations.updateIncident, {
    id: params.id,
    status: parsed.data.status,
    message: parsed.data.message,
    userName: auth.session.name,
    isAcknowledged: parsed.data.isAcknowledged,
  });

  if (!incident) {
    return NextResponse.json({ error: 'Incident not found' }, { status: 404 });
  }

  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'UPDATE_INCIDENT',
    resource: 'INCIDENT',
    resourceId: params.id,
    details: { status: parsed.data.status },
  });

  return NextResponse.json({ incident });
}
