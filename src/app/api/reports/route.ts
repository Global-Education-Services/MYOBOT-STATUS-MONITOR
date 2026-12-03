import { NextRequest, NextResponse } from 'next/server';
import PDFDocument from 'pdfkit';
import { CheckResult, ReportFrequency, RoleType } from '@prisma/client';
import { z } from 'zod';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { convexApi, getConvexClient } from '@/lib/convex-client';
import { calculateUptimeStats, getRangeDates } from '@/lib/uptime';

const scheduleSchema = z.object({
  name: z.string().min(2).max(120),
  frequency: z.nativeEnum(ReportFrequency),
  recipients: z.array(z.string().email()).min(1),
  format: z.enum(['PDF', 'CSV']).default('PDF'),
  includeSsl: z.boolean().default(true),
  includeDomain: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const range = searchParams.get('range') || '30d';
  const format = searchParams.get('format') || 'json';
  const { from, to } = getRangeDates(range, searchParams.get('from'), searchParams.get('to'));

  const convex = getConvexClient();
  const [dashData, sslCerts, domains, scheduledReports] = await Promise.all([
    convex.query(convexApi.overview.getDashboardData, {
      from: from.getTime(),
      to: to.getTime(),
    }) as Promise<{
      monitors: Array<{ id: string; name: string; url: string; status: string; intervalSeconds: number }>;
      checks: Array<{
        monitorId: string;
        timestamp: string;
        result: CheckResult;
        responseTimeMs: number | null;
        isMaintenance: boolean;
      }>;
      recentIncidents: Array<{
        id: string;
        title: string;
        status: string;
        startedAt: string;
        monitor: { name: string };
      }>;
    }>,
    convex.query(convexApi.operations.listSsl, {}),
    convex.query(convexApi.operations.listDomains, {}),
    convex.query(convexApi.operations.listScheduledReports, {}),
  ]);

  const monitorReports = dashData.monitors.map((m) => {
    const mChecks = dashData.checks
      .filter((c) => c.monitorId === m.id)
      .map((c) => ({ ...c, timestamp: new Date(c.timestamp) }));
    const stats = calculateUptimeStats(mChecks, m.intervalSeconds);
    return { id: m.id, name: m.name, url: m.url, status: m.status, ...stats };
  });

  if (format === 'csv') {
    const headers = [
      'Monitor Name',
      'URL',
      'Status',
      'Uptime %',
      'Downtime %',
      'Total Downtime (s)',
      'Avg Response (ms)',
      'Min Response (ms)',
      'Max Response (ms)',
      'Successful Checks',
      'Failed Checks',
    ];
    const rows = monitorReports.map((r) => [
      `"${r.name.replace(/"/g, '""')}"`,
      `"${r.url.replace(/"/g, '""')}"`,
      r.status,
      r.uptimePercentage,
      r.downtimePercentage,
      r.totalDowntimeSeconds,
      r.avgResponseTimeMs,
      r.minResponseTimeMs,
      r.maxResponseTimeMs,
      r.successfulChecks,
      r.failedChecks,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="myobot-report-${range}.csv"`,
      },
    });
  }

  if (format === 'pdf') {
    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(18).text('MYOBOT STATUS MONITOR - Availability Report');
      doc.moveDown(0.3);
      doc
        .fontSize(10)
        .fillColor('#555555')
        .text(`Period: ${from.toISOString().slice(0, 10)} to ${to.toISOString().slice(0, 10)} (${range})`);
      doc.moveDown(1);

      doc.fillColor('#111111').fontSize(13).text('Website Uptime & Response Summary');
      doc.moveDown(0.5);

      for (const r of monitorReports) {
        doc
          .fontSize(10)
          .text(
            `${r.name} (${r.url}) — Status: ${r.status} | Uptime: ${r.uptimePercentage}% | Avg: ${r.avgResponseTimeMs}ms | Failed: ${r.failedChecks}`
          );
        doc.moveDown(0.3);
      }

      doc.moveDown(0.8);
      doc.fontSize(13).text(`Incidents (${dashData.recentIncidents.length})`);
      doc.moveDown(0.4);
      for (const inc of dashData.recentIncidents.slice(0, 20)) {
        doc
          .fontSize(9)
          .text(`• [${inc.status}] ${inc.title} (${inc.monitor.name}) - Started: ${inc.startedAt}`);
      }

      doc.end();
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="myobot-report-${range}.pdf"`,
      },
    });
  }

  return NextResponse.json({
    range: { from: from.toISOString(), to: to.toISOString(), label: range },
    monitorReports,
    incidents: dashData.recentIncidents,
    sslCerts,
    domains,
    scheduledReports,
  });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const body = await req.json();
  const parsed = scheduleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
  }

  const scheduled = (await getConvexClient().mutation(convexApi.operations.createScheduledReport, {
    name: parsed.data.name,
    frequency: parsed.data.frequency,
    recipients: parsed.data.recipients,
    format: parsed.data.format,
    includeSsl: parsed.data.includeSsl,
    includeDomain: parsed.data.includeDomain,
    nextRunAt: Date.now() + 24 * 3600 * 1000,
  })) as { id: string };

  await recordAuditLog({
    userEmail: auth.session.email,
    action: 'CREATE_SCHEDULED_REPORT',
    resource: 'SCHEDULED_REPORT',
    resourceId: scheduled.id,
  });

  return NextResponse.json({ scheduledReport: scheduled }, { status: 201 });
}
