import { NextRequest, NextResponse } from 'next/server';
import { RoleType } from '@prisma/client';
import { z } from 'zod';
import { hashPassword, recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

const createUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(100),
  password: z.string().min(8),
  role: z.nativeEnum(RoleType),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [RoleType.ADMIN]);
  if ('error' in auth) return auth.error;

  const users = await getConvexClient().query(convexApi.operations.listUsers, {});
  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN]);
  if ('error' in auth) return auth.error;

  const body = await req.json();
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const user = (await getConvexClient().mutation(convexApi.operations.createUser, {
    email: parsed.data.email.toLowerCase(),
    name: parsed.data.name,
    passwordHash,
    role: parsed.data.role,
  })) as { id: string; email: string };

  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'CREATE_USER',
    resource: 'USER',
    resourceId: user.id,
    details: { email: user.email, role: parsed.data.role },
  });

  return NextResponse.json({ user }, { status: 201 });
}
