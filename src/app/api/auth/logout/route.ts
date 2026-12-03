import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie, getSessionFromRequest, recordAuditLog } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (session) {
    await recordAuditLog({
      userId: session.userId,
      action: 'LOGOUT',
      resource: 'USER',
      resourceId: session.userId,
      ipAddress: req.headers.get('x-forwarded-for') || 'unknown',
    });
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
