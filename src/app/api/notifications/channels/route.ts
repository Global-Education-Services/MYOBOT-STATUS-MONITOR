import { NextRequest, NextResponse } from 'next/server';
import { NotificationChannelType, RoleType } from '@prisma/client';
import { z } from 'zod';
import { encryptSecret } from '@/lib/crypto';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';

const createChannelSchema = z.object({
  name: z.string().min(2).max(120),
  type: z.nativeEnum(NotificationChannelType),
  config: z.record(z.unknown()),
  isEnabled: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const channels = (await getConvexClient().query(
    convexApi.operations.listNotificationChannels,
    {}
  )) as Array<{
    id: string;
    name: string;
    type: string;
    isEnabled: boolean;
    publicSummary: unknown;
    createdAt: number;
  }>;

  return NextResponse.json({
    channels: channels.map(({ id, name, type, isEnabled, publicSummary, createdAt }) => ({
      id,
      name,
      type,
      isEnabled,
      publicSummary,
      createdAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const body = await req.json();
  const parsed = createChannelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
  }

  const encryptedConfig = encryptSecret(parsed.data.config);
  const publicSummary: Record<string, unknown> = {};
  if (parsed.data.type === NotificationChannelType.SMTP) {
    publicSummary.host = parsed.data.config.host;
    publicSummary.recipients = parsed.data.config.recipients || parsed.data.config.to;
  } else if (parsed.data.type === NotificationChannelType.TELEGRAM) {
    publicSummary.chatId = parsed.data.config.chatId;
  } else if (parsed.data.type === NotificationChannelType.WEBHOOK) {
    publicSummary.url = parsed.data.config.url;
  }

  const channel = (await getConvexClient().mutation(
    convexApi.operations.createNotificationChannel,
    {
      name: parsed.data.name,
      type: parsed.data.type,
      isEnabled: parsed.data.isEnabled,
      encryptedConfig,
      publicSummary,
    }
  )) as { id: string };

  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'CREATE_NOTIFICATION_CHANNEL',
    resource: 'NOTIFICATION_CHANNEL',
    resourceId: channel.id,
  });

  return NextResponse.json({ channel }, { status: 201 });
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

  await getConvexClient().mutation(convexApi.operations.deleteNotificationChannel, { id });
  return NextResponse.json({ ok: true });
}
