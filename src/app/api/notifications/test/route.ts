import { NextRequest, NextResponse } from 'next/server';
import { NotificationEvent, RoleType } from '@prisma/client';
import { z } from 'zod';
import { requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { processNotificationJob } from '@/lib/monitoring/notifier';

const testSchema = z.object({
  channelId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const body = await req.json();
  const parsed = testSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'channelId is required' }, { status: 400 });
  }

  try {
    await processNotificationJob({
      channelIdOverride: parsed.data.channelId,
      event: NotificationEvent.MONITOR_DOWN,
      details: {
        monitorName: 'MYOBOT Test Monitor',
        monitorUrl: 'https://example.com',
        errorDetails: 'This is a test notification from MYOBOT STATUS MONITOR.',
        timestamp: new Date().toISOString(),
      },
    });
    return NextResponse.json({ ok: true, message: 'Test notification sent' });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Test delivery failed' },
      { status: 500 }
    );
  }
}
