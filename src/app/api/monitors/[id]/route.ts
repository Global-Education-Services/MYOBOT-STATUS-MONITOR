import { NextRequest, NextResponse } from 'next/server';
import { CheckResult, HttpMethod, MonitorStatus, RoleType } from '@prisma/client';
import { z } from 'zod';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { validateMonitorUrl } from '@/lib/ssrf';
import { convexApi, getConvexClient } from '@/lib/convex-client';
import { buildUptimeBars, calculateUptimeStats, getRangeDates } from '@/lib/uptime';

const updateMonitorSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  url: z.string().url().optional(),
  method: z.nativeEnum(HttpMethod).optional(),
  intervalSeconds: z.number().int().optional(),
  timeoutMs: z.number().int().min(1000).max(60000).optional(),
  expectedStatusCode: z.number().int().min(100).max(599).optional(),
  expectedKeyword: z.string().max(500).nullable().optional(),
  headers: z.record(z.string()).nullable().optional(),
  body: z.string().max(10000).nullable().optional(),
  followRedirects: z.boolean().optional(),
  verifySsl: z.boolean().optional(),
  responseThresholdMs: z.number().int().min(100).max(60000).optional(),
  failureThreshold: z.number().int().min(1).max(20).optional(),
  recoveryThreshold: z.number().int().min(1).max(20).optional(),
  allowInternal: z.boolean().optional(),
  status: z.enum([MonitorStatus.UP, MonitorStatus.PAUSED]).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const range = searchParams.get('range') || '24h';
  const { from, to } = getRangeDates(range, searchParams.get('from'), searchParams.get('to'));

  const convex = getConvexClient();
  const monitor = (await convex.query(convexApi.monitors.getById, { id: params.id })) as {
    id: string;
    intervalSeconds: number;
  } | null;

  if (!monitor) {
    return NextResponse.json({ error: 'Monitor not found' }, { status: 404 });
  }

  const [rawChecks, incidents] = await Promise.all([
    convex.query(convexApi.monitors.getChecks, {
      monitorId: monitor.id,
      from: from.getTime(),
      to: to.getTime(),
    }) as Promise<
      Array<{
        id: string;
        timestamp: string;
        result: CheckResult;
        responseTimeMs: number | null;
        isMaintenance: boolean;
      }>
    >,
    convex.query(convexApi.operations.listIncidents, { monitorId: monitor.id }),
  ]);

  const parsedChecks = rawChecks.map((c) => ({ ...c, timestamp: new Date(c.timestamp) }));
  const stats = calculateUptimeStats(parsedChecks, monitor.intervalSeconds);
  const uptimeBars = buildUptimeBars(parsedChecks, from, to, 45);
  const failedChecks = rawChecks.filter((c) => c.result !== 'SUCCESS' && c.result !== 'DEGRADED');

  const now = new Date();
  const periods = ['24h', '7d', '30d', '90d', '365d'] as const;
  const periodStats: Record<string, ReturnType<typeof calculateUptimeStats>> = {};
  for (const p of periods) {
    const r = getRangeDates(p, null, now.toISOString());
    const subset = parsedChecks.filter((c) => c.timestamp >= r.from && c.timestamp <= r.to);
    periodStats[p] = calculateUptimeStats(subset, monitor.intervalSeconds);
  }

  return NextResponse.json({
    monitor,
    stats,
    periodStats,
    uptimeBars,
    checks: rawChecks.slice(0, 100),
    failedChecks: failedChecks.slice(0, 50),
    incidents,
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const convex = getConvexClient();
  const existing = (await convex.query(convexApi.monitors.getById, { id: params.id })) as {
    allowInternal: boolean;
  } | null;
  if (!existing) {
    return NextResponse.json({ error: 'Monitor not found' }, { status: 404 });
  }

  const body = await req.json();
  const parsed = updateMonitorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
  }

  if (parsed.data.url) {
    const ssrf = await validateMonitorUrl(parsed.data.url, {
      allowInternal: parsed.data.allowInternal ?? existing.allowInternal,
    });
    if (!ssrf.allowed) {
      return NextResponse.json(
        { error: `URL rejected by SSRF policy: ${ssrf.reason}` },
        { status: 400 }
      );
    }
  }

  const updated = await convex.mutation(convexApi.monitors.update, {
    id: params.id,
    patch: parsed.data,
  });

  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'UPDATE_MONITOR',
    resource: 'MONITOR',
    resourceId: params.id,
    details: parsed.data,
  });

  return NextResponse.json({ monitor: updated });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  await getConvexClient().mutation(convexApi.monitors.remove, { id: params.id });
  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'DELETE_MONITOR',
    resource: 'MONITOR',
    resourceId: params.id,
  });

  return NextResponse.json({ ok: true });
}
