import { NextRequest, NextResponse } from 'next/server';
import { RoleType } from '@prisma/client';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  await getConvexClient().mutation(convexApi.operations.deleteMaintenance, { id: params.id });
  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'DELETE_MAINTENANCE',
    resource: 'MAINTENANCE_WINDOW',
    resourceId: params.id,
  });

  return NextResponse.json({ ok: true });
}
