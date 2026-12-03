import IORedis from 'ioredis';
import { Queue } from 'bullmq';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

let redisConnection: IORedis | null = null;

export function getRedisConnection(): IORedis {
  if (!redisConnection) {
    redisConnection = new IORedis(REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
    });
  }
  return redisConnection;
}

export const QUEUE_NAMES = {
  MONITOR_CHECKS: 'myobot-monitor-checks',
  SSL_CHECKS: 'myobot-ssl-checks',
  DOMAIN_CHECKS: 'myobot-domain-checks',
  NOTIFICATIONS: 'myobot-notifications',
  REPORTS: 'myobot-reports',
} as const;

let monitorQueue: Queue | null = null;
let sslQueue: Queue | null = null;
let domainQueue: Queue | null = null;
let notificationQueue: Queue | null = null;
let reportQueue: Queue | null = null;

export function getMonitorQueue(): Queue {
  if (!monitorQueue) {
    monitorQueue = new Queue(QUEUE_NAMES.MONITOR_CHECKS, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 500,
        removeOnFail: 1000,
      },
    });
  }
  return monitorQueue;
}

export function getSslQueue(): Queue {
  if (!sslQueue) {
    sslQueue = new Queue(QUEUE_NAMES.SSL_CHECKS, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      },
    });
  }
  return sslQueue;
}

export function getDomainQueue(): Queue {
  if (!domainQueue) {
    domainQueue = new Queue(QUEUE_NAMES.DOMAIN_CHECKS, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 10000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      },
    });
  }
  return domainQueue;
}

export function getNotificationQueue(): Queue {
  if (!notificationQueue) {
    notificationQueue = new Queue(QUEUE_NAMES.NOTIFICATIONS, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 4,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 1000,
        removeOnFail: 2000,
      },
    });
  }
  return notificationQueue;
}

export function getReportQueue(): Queue {
  if (!reportQueue) {
    reportQueue = new Queue(QUEUE_NAMES.REPORTS, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 10000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }
  return reportQueue;
}
