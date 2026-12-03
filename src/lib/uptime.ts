import { CheckResult } from '@prisma/client';

export interface CheckRecord {
  timestamp: Date;
  result: CheckResult;
  responseTimeMs: number | null;
  isMaintenance: boolean;
}

export interface UptimeStats {
  uptimePercentage: number;
  downtimePercentage: number;
  totalDowntimeSeconds: number;
  maintenanceSeconds: number;
  avgResponseTimeMs: number;
  minResponseTimeMs: number;
  maxResponseTimeMs: number;
  totalChecks: number;
  successfulChecks: number;
  failedChecks: number;
  maintenanceChecks: number;
}

export interface UptimeBarBucket {
  index: number;
  start: string;
  end: string;
  status: 'UP' | 'DEGRADED' | 'DOWN' | 'MAINTENANCE' | 'NO_DATA';
  uptimePercentage: number | null;
  avgResponseTimeMs: number | null;
  totalChecks: number;
  failedChecks: number;
}

const SUCCESS_RESULTS = new Set<CheckResult>([CheckResult.SUCCESS, CheckResult.DEGRADED]);

/**
 * Computes accurate uptime, downtime, and response time metrics from check history.
 * Maintenance checks are separated from unplanned downtime.
 */
export function calculateUptimeStats(
  checks: CheckRecord[],
  intervalSeconds: number = 60
): UptimeStats {
  if (checks.length === 0) {
    return {
      uptimePercentage: 100,
      downtimePercentage: 0,
      totalDowntimeSeconds: 0,
      maintenanceSeconds: 0,
      avgResponseTimeMs: 0,
      minResponseTimeMs: 0,
      maxResponseTimeMs: 0,
      totalChecks: 0,
      successfulChecks: 0,
      failedChecks: 0,
      maintenanceChecks: 0,
    };
  }

  let successfulChecks = 0;
  let failedChecks = 0;
  let maintenanceChecks = 0;
  const responseTimes: number[] = [];

  for (const c of checks) {
    if (c.isMaintenance) {
      maintenanceChecks++;
      continue;
    }
    if (SUCCESS_RESULTS.has(c.result)) {
      successfulChecks++;
    } else {
      failedChecks++;
    }
    if (typeof c.responseTimeMs === 'number' && c.responseTimeMs >= 0) {
      responseTimes.push(c.responseTimeMs);
    }
  }

  const billableChecks = successfulChecks + failedChecks;
  const uptimePercentage =
    billableChecks === 0 ? 100 : Number(((successfulChecks / billableChecks) * 100).toFixed(3));
  const downtimePercentage = Number((100 - uptimePercentage).toFixed(3));
  const totalDowntimeSeconds = failedChecks * intervalSeconds;
  const maintenanceSeconds = maintenanceChecks * intervalSeconds;

  const avgResponseTimeMs =
    responseTimes.length > 0
      ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length)
      : 0;
  const minResponseTimeMs = responseTimes.length > 0 ? Math.min(...responseTimes) : 0;
  const maxResponseTimeMs = responseTimes.length > 0 ? Math.max(...responseTimes) : 0;

  return {
    uptimePercentage,
    downtimePercentage,
    totalDowntimeSeconds,
    maintenanceSeconds,
    avgResponseTimeMs,
    minResponseTimeMs,
    maxResponseTimeMs,
    totalChecks: checks.length,
    successfulChecks,
    failedChecks,
    maintenanceChecks,
  };
}

/**
 * Builds visual uptime bar buckets (like Better Stack) across a time window.
 */
export function buildUptimeBars(
  checks: CheckRecord[],
  from: Date,
  to: Date,
  bucketCount: number = 45
): UptimeBarBucket[] {
  const startMs = from.getTime();
  const endMs = to.getTime();
  const totalMs = Math.max(endMs - startMs, 1);
  const bucketMs = totalMs / bucketCount;

  const buckets: UptimeBarBucket[] = Array.from({ length: bucketCount }, (_, i) => ({
    index: i,
    start: new Date(startMs + i * bucketMs).toISOString(),
    end: new Date(startMs + (i + 1) * bucketMs).toISOString(),
    status: 'NO_DATA',
    uptimePercentage: null,
    avgResponseTimeMs: null,
    totalChecks: 0,
    failedChecks: 0,
  }));

  const grouped: CheckRecord[][] = Array.from({ length: bucketCount }, () => []);

  for (const c of checks) {
    const t = c.timestamp.getTime();
    if (t < startMs || t > endMs) continue;
    const idx = Math.min(bucketCount - 1, Math.floor((t - startMs) / bucketMs));
    grouped[idx].push(c);
  }

  for (let i = 0; i < bucketCount; i++) {
    const items = grouped[i];
    if (items.length === 0) continue;

    const maint = items.filter((c) => c.isMaintenance).length;
    const nonMaint = items.filter((c) => !c.isMaintenance);
    const failed = nonMaint.filter((c) => !SUCCESS_RESULTS.has(c.result)).length;
    const degraded = nonMaint.filter((c) => c.result === CheckResult.DEGRADED).length;
    const rts = items
      .map((c) => c.responseTimeMs)
      .filter((v): v is number => typeof v === 'number');

    buckets[i].totalChecks = items.length;
    buckets[i].failedChecks = failed;
    buckets[i].avgResponseTimeMs =
      rts.length > 0 ? Math.round(rts.reduce((a, b) => a + b, 0) / rts.length) : null;

    if (nonMaint.length === 0 && maint > 0) {
      buckets[i].status = 'MAINTENANCE';
      buckets[i].uptimePercentage = 100;
    } else {
      const pct = ((nonMaint.length - failed) / Math.max(nonMaint.length, 1)) * 100;
      buckets[i].uptimePercentage = Number(pct.toFixed(2));
      if (failed > 0 && failed === nonMaint.length) {
        buckets[i].status = 'DOWN';
      } else if (failed > 0 || degraded > 0) {
        buckets[i].status = 'DEGRADED';
      } else {
        buckets[i].status = 'UP';
      }
    }
  }

  return buckets;
}

export function getRangeDates(range: string, customFrom?: string | null, customTo?: string | null): {
  from: Date;
  to: Date;
} {
  const to = customTo ? new Date(customTo) : new Date();
  const hoursMap: Record<string, number> = {
    '24h': 24,
    '7d': 24 * 7,
    '30d': 24 * 30,
    '90d': 24 * 90,
    '365d': 24 * 365,
  };

  if (range === 'custom' && customFrom) {
    return { from: new Date(customFrom), to };
  }

  const hours = hoursMap[range] ?? 24;
  return { from: new Date(to.getTime() - hours * 3600 * 1000), to };
}
