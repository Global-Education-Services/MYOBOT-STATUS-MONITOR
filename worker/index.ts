import http from 'http';
import { Worker } from 'bullmq';
import { HttpMethod, NotificationEvent } from '@prisma/client';
import { convexApi, getConvexClient } from '../src/lib/convex-client';
import { getNotificationQueue, getRedisConnection, QUEUE_NAMES } from '../src/lib/redis';
import { executeHttpCheck } from '../src/lib/monitoring/http-checker';
import { processCheckOutcome } from '../src/lib/monitoring/incident-engine';
import { getTriggeredSslWarningThreshold, inspectSslCertificate } from '../src/lib/monitoring/ssl-checker';
import { inspectDomainExpiry } from '../src/lib/monitoring/domain-checker';
import { NotificationJobPayload, processNotificationJob } from '../src/lib/monitoring/notifier';

const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY || 10);
const LOCATION = process.env.MONITOR_LOCATION || 'Primary-DC';
const HEALTH_PORT = Number(process.env.WORKER_HEALTH_PORT || 4002);

async function main(): Promise<void> {
  console.log(`[MYOBOT Worker] Starting Convex-backed workers (concurrency=${CONCURRENCY}, location=${LOCATION})`);
  const connection = getRedisConnection();
  const convex = getConvexClient();

  const monitorWorker = new Worker<{ monitorId: string }>(
    QUEUE_NAMES.MONITOR_CHECKS,
    async (job) => {
      const monitor = (await convex.query(convexApi.monitors.getById, {
        id: job.data.monitorId,
      })) as {
        id: string;
        url: string;
        method: HttpMethod;
        status: string;
        timeoutMs: number;
        expectedStatusCode: number;
        expectedKeyword?: string | null;
        headers?: Record<string, string> | null;
        body?: string | null;
        followRedirects: boolean;
        verifySsl: boolean;
        responseThresholdMs: number;
        allowInternal: boolean;
      } | null;

      if (!monitor || monitor.status === 'PAUSED') return;

      const checkOutput = await executeHttpCheck({
        url: monitor.url,
        method: monitor.method,
        timeoutMs: monitor.timeoutMs,
        expectedStatusCode: monitor.expectedStatusCode,
        expectedKeyword: monitor.expectedKeyword,
        headers: monitor.headers ?? null,
        body: monitor.body,
        followRedirects: monitor.followRedirects,
        verifySsl: monitor.verifySsl,
        responseThresholdMs: monitor.responseThresholdMs,
        allowInternal: monitor.allowInternal,
      });

      await processCheckOutcome(monitor.id, checkOutput, LOCATION);
    },
    { connection, concurrency: CONCURRENCY }
  );

  const sslWorker = new Worker<{ monitorId: string }>(
    QUEUE_NAMES.SSL_CHECKS,
    async (job) => {
      const monitor = (await convex.query(convexApi.monitors.getById, {
        id: job.data.monitorId,
      })) as {
        id: string;
        name: string;
        url: string;
        allowInternal: boolean;
        sslCertificate?: { lastWarnedDays?: number | null } | null;
      } | null;

      if (!monitor || !monitor.url.startsWith('https://')) return;

      const ssl = await inspectSslCertificate(monitor.url, {
        allowInternal: monitor.allowInternal,
      });

      const threshold = getTriggeredSslWarningThreshold(
        ssl.daysRemaining,
        monitor.sslCertificate?.lastWarnedDays ?? null
      );

      await convex.mutation(convexApi.monitors.upsertSsl, {
        monitorId: monitor.id,
        isValid: ssl.isValid,
        hostnameVerified: ssl.hostnameVerified,
        issuer: ssl.issuer ?? undefined,
        subject: ssl.subject ?? undefined,
        validFrom: ssl.validFrom?.getTime(),
        expiresAt: ssl.expiresAt?.getTime(),
        daysRemaining: ssl.daysRemaining ?? undefined,
        serialNumber: ssl.serialNumber ?? undefined,
        fingerprint256: ssl.fingerprint256 ?? undefined,
        chain: ssl.chain,
        errorDetails: ssl.errorDetails ?? undefined,
        lastWarnedDays: threshold ?? monitor.sslCertificate?.lastWarnedDays ?? undefined,
        lastCheckedAt: Date.now(),
      });

      const nQueue = getNotificationQueue();
      if (!ssl.isValid) {
        await nQueue.add('dispatch', {
          monitorId: monitor.id,
          event: NotificationEvent.SSL_FAILED,
          details: {
            monitorName: monitor.name,
            monitorUrl: monitor.url,
            errorDetails: ssl.errorDetails || 'SSL certificate validation failed',
            timestamp: new Date().toISOString(),
          },
        });
      } else if (threshold !== null) {
        await nQueue.add('dispatch', {
          monitorId: monitor.id,
          event: NotificationEvent.SSL_EXPIRING,
          details: {
            monitorName: monitor.name,
            monitorUrl: monitor.url,
            errorDetails: `SSL certificate expires in ${ssl.daysRemaining} day(s) (threshold: ${threshold}d)`,
            timestamp: new Date().toISOString(),
          },
        });
      }
    },
    { connection, concurrency: 4 }
  );

  const domainWorker = new Worker<{ monitorId: string }>(
    QUEUE_NAMES.DOMAIN_CHECKS,
    async (job) => {
      const monitor = (await convex.query(convexApi.monitors.getById, {
        id: job.data.monitorId,
      })) as {
        id: string;
        name: string;
        url: string;
        domain?: { lastWarnedDays?: number | null } | null;
      } | null;

      if (!monitor) return;

      const domainInfo = await inspectDomainExpiry(monitor.url);
      const threshold = getTriggeredSslWarningThreshold(
        domainInfo.daysRemaining,
        monitor.domain?.lastWarnedDays ?? null
      );

      await convex.mutation(convexApi.monitors.upsertDomain, {
        monitorId: monitor.id,
        domainName: domainInfo.domainName,
        registrar: domainInfo.registrar ?? undefined,
        expiresAt: domainInfo.expiresAt?.getTime(),
        daysRemaining: domainInfo.daysRemaining ?? undefined,
        registrationStatus: domainInfo.registrationStatus ?? undefined,
        verificationStatus: domainInfo.verificationStatus,
        lookupSource: domainInfo.lookupSource ?? undefined,
        rawSummary: domainInfo.rawSummary ?? undefined,
        errorDetails: domainInfo.errorDetails ?? undefined,
        lastWarnedDays: threshold ?? monitor.domain?.lastWarnedDays ?? undefined,
        lastCheckedAt: Date.now(),
      });

      if (threshold !== null) {
        await getNotificationQueue().add('dispatch', {
          monitorId: monitor.id,
          event: NotificationEvent.DOMAIN_EXPIRING,
          details: {
            monitorName: monitor.name,
            monitorUrl: monitor.url,
            errorDetails: `Domain ${domainInfo.domainName} expires in ${domainInfo.daysRemaining} day(s)`,
            timestamp: new Date().toISOString(),
          },
        });
      }
    },
    { connection, concurrency: 2 }
  );

  const notificationWorker = new Worker<NotificationJobPayload>(
    QUEUE_NAMES.NOTIFICATIONS,
    async (job) => {
      await processNotificationJob(job.data);
    },
    { connection, concurrency: 5 }
  );

  const healthServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'ok',
        backend: 'convex',
        service: 'myobot-worker',
        concurrency: CONCURRENCY,
      })
    );
  });
  healthServer.listen(HEALTH_PORT, () => {
    console.log(`[MYOBOT Worker] Health endpoint listening on :${HEALTH_PORT}`);
  });

  const shutdown = async () => {
    console.log('[MYOBOT Worker] Shutting down workers gracefully...');
    await Promise.all([
      monitorWorker.close(),
      sslWorker.close(),
      domainWorker.close(),
      notificationWorker.close(),
    ]);
    healthServer.close();
    await connection.quit();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[MYOBOT Worker] Fatal error:', err);
  process.exit(1);
});
