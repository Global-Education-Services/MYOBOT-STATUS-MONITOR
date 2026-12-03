import { NextRequest, NextResponse } from 'next/server';
import { CheckResult } from '@prisma/client';
import { convexApi, getConvexClient } from '@/lib/convex-client';
import { buildUptimeBars, calculateUptimeStats, getRangeDates } from '@/lib/uptime';

export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } }
) {
  const convex = getConvexClient();
  const page = (await convex.query(convexApi.operations.getStatusPageBySlug, {
    slug: params.slug,
  })) as {
    id: string;
    isPublic: boolean;
    showIncidents: boolean;
    services: Array<{
      id: string;
      monitorId: string;
      groupName: string;
      displayName?: string | null;
      monitor: { id: string; name: string; status: string; intervalSeconds: number };
    }>;
  } | null;

  if (!page) {
    return NextResponse.json({ error: 'Status page not found' }, { status: 404 });
  }

  const monitorIds = new Set(page.services.map((s) => s.monitorId));
  const { from, to } = getRangeDates('30d');

  const [dashData, allIncidents, allMaintenances] = await Promise.all([
    convex.query(convexApi.overview.getDashboardData, {
      from: from.getTime(),
      to: to.getTime(),
    }) as Promise<{
      checks: Array<{
        monitorId: string;
        timestamp: string;
        result: CheckResult;
        responseTimeMs: number | null;
        isMaintenance: boolean;
      }>;
    }>,
    page.showIncidents
      ? (convex.query(convexApi.operations.listIncidents, {}) as Promise<
          Array<{ monitor: { id: string } }>
        >)
      : Promise.resolve([]),
    convex.query(convexApi.operations.listMaintenance, {}) as Promise<
      Array<{ isActive: boolean; endTime: string; monitorIds: string[] }>
    >,
  ]);

  const servicesWithStats = page.services.map((svc) => {
    const svcChecks = dashData.checks
      .filter((c) => c.monitorId === svc.monitorId)
      .map((c) => ({ ...c, timestamp: new Date(c.timestamp) }));
    const stats = calculateUptimeStats(svcChecks, svc.monitor.intervalSeconds);
    const uptimeBars = buildUptimeBars(svcChecks, from, to, 30);
    return { ...svc, stats, uptimeBars };
  });

  const incidents = allIncidents.filter((inc) => monitorIds.has(inc.monitor.id)).slice(0, 20);
  const now = new Date();
  const maintenances = allMaintenances.filter(
    (m) =>
      m.isActive &&
      new Date(m.endTime) >= now &&
      m.monitorIds.some((mid) => monitorIds.has(mid))
  );

  return NextResponse.json({
    statusPage: { ...page, services: servicesWithStats },
    incidents,
    maintenances,
  });
}
