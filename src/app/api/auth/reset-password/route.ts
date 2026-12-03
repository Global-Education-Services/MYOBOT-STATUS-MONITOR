import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { hashPassword, recordAuditLog } from '@/lib/auth';

const requestSchema = z.object({
  email: z.string().email(),
});

const confirmSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if ('token' in body && 'newPassword' in body) {
      const parsed = confirmSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid token or password (min 8 chars)' }, { status: 400 });
      }
      const user = await prisma.user.findFirst({
        where: {
          resetToken: parsed.data.token,
          resetTokenExpiry: { gt: new Date() },
        },
      });
      if (!user) {
        return NextResponse.json({ error: 'Reset token is invalid or expired' }, { status: 400 });
      }
      const passwordHash = await hashPassword(parsed.data.newPassword);
      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          resetToken: null,
          resetTokenExpiry: null,
        },
      });
      await recordAuditLog({
        userId: user.id,
        action: 'PASSWORD_RESET_COMPLETED',
        resource: 'USER',
        resourceId: user.id,
      });
      return NextResponse.json({ message: 'Password updated successfully' });
    }

    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid email' }, { status: 400 });
    }
    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
    });
    if (user) {
      const resetToken = crypto.randomBytes(24).toString('hex');
      const resetTokenExpiry = new Date(Date.now() + 3600 * 1000);
      await prisma.user.update({
        where: { id: user.id },
        data: { resetToken, resetTokenExpiry },
      });
      await recordAuditLog({
        userId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        resource: 'USER',
        resourceId: user.id,
      });
    }
    return NextResponse.json({
      message: 'If an account exists for that email, a password reset token has been generated.',
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Password reset error' },
      { status: 500 }
    );
  }
}
