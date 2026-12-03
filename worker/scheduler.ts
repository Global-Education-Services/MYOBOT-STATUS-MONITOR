import http from 'http';
import { convexApi, getConvexClient } from '../src/lib/convex-client';
import {
  getDomainQueue,
  getMonitorQueue,
  getRedisConnection,
  getSslQueue,
} from '../src/lib/redis';

const POLL_INTERVAL_MS = Number(process.env.SCHEDULER_POLL_INTERVAL_MS || 5000);
const HEALTH_PORT = Number(process.env.SCHEDULER_HEALTH_PORT || 4001);
const RETENTION_DAYS = Number(process.env.CHECK_RETENTION_DAYS || 365);

let isShuttingDown = false;
let lastTickAt = new Date();

async function scheduleDueMonitors(): Promise<void> {
  const convex = getConvexClient();
  const now = Date.now();
  const dueMonitors = (await convex.query(convexApi.monitors.listDue, { now })) as Array<{
    id: string;
    intervalSeconds: number;
  }>;

  const monitorQueue = getMonitorQueue();
  for (const m of dueMonitors) {
    const bucket = Math.floor(now / Math.max(m.intervalSeconds * 1000, 10000));
    const jobId = `check-${m.id}-${bucket}`;
    await monitorQueue.add('http-check', { monitorId: m.id }, { jobId });
  }
}

async function scheduleSslAndDomainChecks(): Promise<void> {
  const convex = getConvexClient();
  const sixHoursAgo = Date.now() - 6 * 3600 * 1000;
  const twentyFourHoursAgo = Date.now() - 24 * 3600 * 1000;

  const monitors = (await convex.query(convexApi.monitors.list, {})) as Array<{
    id: string;
    url: string;
    status: string;
    sslCertificate?: { lastCheckedAt: number } | null;
    domain?: { lastCheckedAt: number } | null;
  }>;

  const sslQueue = getSslQueue();
  const domainQueue = getDomainQueue();

  for (const m of monitors) {
    if (m.status === 'PAUSED') continue;
    if (m.url.startsWith('https://')) {
      if (!m.sslCertificate || m.sslCertificate.lastCheckedAt < sixHoursAgo) {
        await sslQueue.add(
          'ssl-check',
          { monitorId: m.id },
          { jobId: `ssl-${m.id}-${Math.floor(Date.now() / (6 * 3600 * 1000))}` }
        );
      }
    }
    if (!m.domain || m.domain.lastCheckedAt < twentyFourHoursAgo) {
      await domainQueue.add(
        'domain-check',
        { monitorId: m.id },
        { jobId: `domain-${m.id}-${Math.floor(Date.now() / (24 * 3600 * 1000))}` }
      );
    }
  }
}

async function cleanupOldChecks(): Promise<void> {
  const cutoffMs = Date.now() - RETENTION_DAYS * 24 * 3600 * 1000;
  await getConvexClient().mutation(convexApi.monitors.cleanupOldChecks, { cutoffMs });
}

async function main(): Promise<void> {
  console.log('[MYOBOT Scheduler] Starting Convex-backed monitoring scheduler...');

  const healthServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'ok',
        backend: 'convex',
        service: 'myobot-scheduler',
        lastTickAt: lastTickAt.toISOString(),
      })
    );
  });
  healthServer.listen(HEALTH_PORT, () => {
    console.log(`[MYOBOT Scheduler] Health endpoint listening on :${HEALTH_PORT}`);
  });

  let tickCount = 0;
  const runTick = async () => {
    if (isShuttingDown) return;
    try {
      await scheduleDueMonitors();
      if (tickCount % 12 === 0) {
        await scheduleSslAndDomainChecks();
      }
      if (tickCount % 720 === 0) {
        await cleanupOldChecks();
      }
      lastTickAt = new Date();
      tickCount++;
    } catch (err) {
      console.error('[MYOBOT Scheduler] Tick error:', err);
    }
  };

  await runTick();
  const timer = setInterval(runTick, POLL_INTERVAL_MS);

  const shutdown = async () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log('[MYOBOT Scheduler] Shutting down gracefully...');
    clearInterval(timer);
    healthServer.close();
    await getRedisConnection().quit();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[MYOBOT Scheduler] Fatal error:', err);
  process.exit(1);
});
