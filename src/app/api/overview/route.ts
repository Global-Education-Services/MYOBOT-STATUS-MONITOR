import { NextRequest, NextResponse } from 'next/server';
import { CheckResult, MonitorStatus } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';
import { buildUptimeBars, calculateUptimeStats, getRangeDates } from '@/lib/uptime';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const range = searchParams.get('range') || '24h';
  const { from, to } = getRangeDates(range, searchParams.get('from'), searchParams.get('to'));

  const data = (await getConvexClient().query(convexApi.overview.getDashboardData, {
    from: from.getTime(),
    to: to.getTime(),
  })) as {
    monitors: Array<{ id: string; status: string }>;
    checks: Array<{
      monitorId: string;
      timestamp: string;
      result: CheckResult;
      responseTimeMs: number | null;
      isMaintenance: boolean;
    }>;
    activeIncidents: number;
    recentIncidents: unknown[];
    recentChecks: unknown[];
    expiringSsl: unknown[];
    expiringDomains: unknown[];
  };

  const parsedChecks = data.checks.map((c) => ({
    ...c,
    timestamp: new Date(c.timestamp),
  }));

  const overallStats = calculateUptimeStats(parsedChecks, 60);
  const uptimeBars = buildUptimeBars(parsedChecks, from, to, 45);
  const responseTrend = uptimeBars.map((b) => ({
    time: b.start,
    avgResponseTimeMs: b.avgResponseTimeMs ?? 0,
    uptimePercentage: b.uptimePercentage ?? 100,
  }));

  return NextResponse.json({
    range: { from: from.toISOString(), to: to.toISOString(), label: range },
    summary: {
      totalMonitors: data.monitors.length,
      onlineCount: data.monitors.filter((m) => m.status === MonitorStatus.UP).length,
      downCount: data.monitors.filter((m) => m.status === MonitorStatus.DOWN).length,
      degradedCount: data.monitors.filter((m) => m.status === MonitorStatus.DEGRADED).length,
      overallUptimePercentage: overallStats.uptimePercentage,
      avgResponseTimeMs: overallStats.avgResponseTimeMs,
      activeIncidents: data.activeIncidents,
      sslExpiringSoonCount: data.expiringSsl.length,
      domainsExpiringSoonCount: data.expiringDomains.length,
    },
    uptimeBars,
    responseTrend,
    monitors: data.monitors,
    recentIncidents: data.recentIncidents,
    recentChecks: data.recentChecks,
    expiringSsl: data.expiringSsl,
    expiringDomains: data.expiringDomains,
  });
}
