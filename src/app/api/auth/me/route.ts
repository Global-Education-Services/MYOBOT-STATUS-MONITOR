import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';

export async function GET(req: NextRequest) {
  if (process.env.REQUIRE_AUTH !== 'true') {
    return NextResponse.json({
      user: {
        userId: 'local-admin',
        email: 'admin@myobot.local',
        name: 'MYOBOT Admin',
        role: 'ADMIN',
      },
    });
  }

  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  return NextResponse.json({ user: session });
}
