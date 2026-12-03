import { NextRequest, NextResponse } from 'next/server';
import { HttpMethod, RoleType } from '@prisma/client';
import { z } from 'zod';
import { recordAuditLog, requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { validateMonitorUrl } from '@/lib/ssrf';
import { convexApi, getConvexClient } from '@/lib/convex-client';
import { getMonitorQueue } from '@/lib/redis';

const ALLOWED_INTERVALS = [30, 60, 300, 600, 900, 1800];

const createMonitorSchema = z.object({
  name: z.string().min(1).max(120),
  url: z.string().url(),
  method: z.nativeEnum(HttpMethod).default(HttpMethod.GET),
  intervalSeconds: z
    .number()
    .int()
    .refine((v) => ALLOWED_INTERVALS.includes(v), {
      message: 'Interval must be 30s, 1m, 5m, 10m, 15m, or 30m',
    })
    .default(60),
  timeoutMs: z.number().int().min(1000).max(60000).default(10000),
  expectedStatusCode: z.number().int().min(100).max(599).default(200),
  expectedKeyword: z.string().max(500).nullable().optional(),
  headers: z.record(z.string()).nullable().optional(),
  body: z.string().max(10000).nullable().optional(),
  followRedirects: z.boolean().default(true),
  verifySsl: z.boolean().default(true),
  responseThresholdMs: z.number().int().min(100).max(60000).default(2000),
  failureThreshold: z.number().int().min(1).max(20).default(3),
  recoveryThreshold: z.number().int().min(1).max(20).default(2),
  allowInternal: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const monitors = await getConvexClient().query(convexApi.monitors.list, {});
  return NextResponse.json({ monitors });
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createMonitorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Validation failed' },
        { status: 400 }
      );
    }

    const ssrf = await validateMonitorUrl(parsed.data.url, {
      allowInternal: parsed.data.allowInternal,
    });
    if (!ssrf.allowed) {
      return NextResponse.json(
        { error: `URL rejected by SSRF policy: ${ssrf.reason}` },
        { status: 400 }
      );
    }

    const monitor = (await getConvexClient().mutation(convexApi.monitors.create, {
      name: parsed.data.name,
      url: parsed.data.url,
      method: parsed.data.method,
      intervalSeconds: parsed.data.intervalSeconds,
      timeoutMs: parsed.data.timeoutMs,
      expectedStatusCode: parsed.data.expectedStatusCode,
      expectedKeyword: parsed.data.expectedKeyword || undefined,
      headers: parsed.data.headers ?? undefined,
      body: parsed.data.body || undefined,
      followRedirects: parsed.data.followRedirects,
      verifySsl: parsed.data.verifySsl,
      responseThresholdMs: parsed.data.responseThresholdMs,
      failureThreshold: parsed.data.failureThreshold,
      recoveryThreshold: parsed.data.recoveryThreshold,
      allowInternal: parsed.data.allowInternal,
    })) as { id: string; name: string; url: string };

    try {
      await getMonitorQueue().add('http-check', { monitorId: monitor.id });
    } catch {
      // Redis optional when running without queue
    }

    await recordAuditLog({
      userEmail: auth.session.email,
      action: 'CREATE_MONITOR',
      resource: 'MONITOR',
      resourceId: monitor.id,
      details: { name: monitor.name, url: monitor.url },
    });

    return NextResponse.json({ monitor }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create monitor' },
      { status: 500 }
    );
  }
}
