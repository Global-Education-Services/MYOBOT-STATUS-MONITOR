import { NextRequest, NextResponse } from 'next/server';
import { RoleType } from '@prisma/client';
import { z } from 'zod';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

const createStatusPageSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens'),
  customDomain: z.string().max(200).nullable().optional(),
  description: z.string().max(1000).nullable().optional(),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#10b981'),
  isPublic: z.boolean().default(true),
  showUptime: z.boolean().default(true),
  showIncidents: z.boolean().default(true),
  services: z
    .array(
      z.object({
        monitorId: z.string().min(1),
        groupName: z.string().default('Core Services'),
        displayName: z.string().optional(),
      })
    )
    .min(1),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const statusPages = await getConvexClient().query(convexApi.operations.listStatusPages, {});
  return NextResponse.json({ statusPages });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const body = await req.json();
  const parsed = createStatusPageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
  }

  const page = (await getConvexClient().mutation(convexApi.operations.createStatusPage, {
    name: parsed.data.name,
    slug: parsed.data.slug,
    customDomain: parsed.data.customDomain || undefined,
    description: parsed.data.description || undefined,
    brandColor: parsed.data.brandColor,
    isPublic: parsed.data.isPublic,
    showUptime: parsed.data.showUptime,
    showIncidents: parsed.data.showIncidents,
    services: parsed.data.services.map((s) => ({
      monitorId: s.monitorId,
      groupName: s.groupName,
      displayName: s.displayName || undefined,
    })),
  })) as { id: string };

  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'CREATE_STATUS_PAGE',
    resource: 'STATUS_PAGE',
    resourceId: page.id,
  });

  return NextResponse.json({ statusPage: page }, { status: 201 });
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

  await getConvexClient().mutation(convexApi.operations.deleteStatusPage, { id });
  return NextResponse.json({ ok: true });
}
