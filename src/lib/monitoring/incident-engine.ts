import {
  CheckResult,
  IncidentSeverity,
  MonitorStatus,
  NotificationEvent,
} from '@prisma/client';
import { getNotificationQueue } from '../redis';
import { HttpCheckOutput } from './http-checker';

export interface MaintenanceCheckResult {
  inMaintenance: boolean;
  suppressAlerts: boolean;
  windowTitle?: string;
}

export function isWindowActiveAt(
  window: {
    startTime: Date;
    endTime: Date;
    isRecurring: boolean;
    recurrenceRule: string | null;
    isActive: boolean;
  },
  now: Date
): boolean {
  if (!window.isActive) return false;
  if (now >= window.startTime && now <= window.endTime) {
    return true;
  }
  if (!window.isRecurring || !window.recurrenceRule || now < window.startTime) {
    return false;
  }

  const durationMs = window.endTime.getTime() - window.startTime.getTime();
  if (durationMs <= 0) return false;

  const elapsedMs = now.getTime() - window.startTime.getTime();
  if (window.recurrenceRule === 'DAILY') {
    const dayMs = 24 * 3600 * 1000;
    const offset = elapsedMs % dayMs;
    return offset <= durationMs;
  }
  if (window.recurrenceRule === 'WEEKLY') {
    const weekMs = 7 * 24 * 3600 * 1000;
    const offset = elapsedMs % weekMs;
    return offset <= durationMs;
  }
  if (window.recurrenceRule === 'MONTHLY') {
    const startDay = window.startTime.getUTCDate();
    if (now.getUTCDate() !== startDay) return false;
    const candidateStart = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        startDay,
        window.startTime.getUTCHours(),
        window.startTime.getUTCMinutes(),
        window.startTime.getUTCSeconds()
      )
    );
    const diff = now.getTime() - candidateStart.getTime();
    return diff >= 0 && diff <= durationMs;
  }
  return false;
}

export async function checkActiveMaintenance(
  monitorId: string,
  now: Date = new Date()
): Promise<MaintenanceCheckResult> {
  try {
    const { convexApi, getConvexClient } = await import('../convex-client');
    const windows = (await getConvexClient().query(
      convexApi.operations.listMaintenance,
      {}
    )) as Array<{
      title: string;
      startTime: string;
      endTime: string;
      isRecurring: boolean;
      recurrenceRule?: string | null;
      suppressAlerts: boolean;
      isActive: boolean;
      monitorIds: string[];
    }>;

    for (const w of windows) {
      if (!w.monitorIds.includes(monitorId)) continue;
      if (
        isWindowActiveAt(
          {
            startTime: new Date(w.startTime),
            endTime: new Date(w.endTime),
            isRecurring: w.isRecurring,
            recurrenceRule: w.recurrenceRule ?? null,
            isActive: w.isActive,
          },
          now
        )
      ) {
        return {
          inMaintenance: true,
          suppressAlerts: w.suppressAlerts,
          windowTitle: w.title,
        };
      }
    }
  } catch {
    // Fallback if Convex is not yet connected
  }

  return { inMaintenance: false, suppressAlerts: false };
}

export interface ThresholdEvaluationInput {
  currentStatus: MonitorStatus;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  failureThreshold: number;
  recoveryThreshold: number;
  checkResult: CheckResult;
  inMaintenance: boolean;
}

export interface ThresholdEvaluationOutput {
  nextStatus: MonitorStatus;
  nextConsecutiveFailures: number;
  nextConsecutiveSuccesses: number;
  shouldCreateIncident: boolean;
  shouldResolveIncident: boolean;
  notificationEvent: NotificationEvent | null;
}

/**
 * Pure state machine for monitor threshold evaluation.
 * Prevents duplicate incidents and respects maintenance windows.
 */
export function evaluateMonitorThresholds(
  input: ThresholdEvaluationInput
): ThresholdEvaluationOutput {
  if (input.currentStatus === MonitorStatus.PAUSED) {
    return {
      nextStatus: MonitorStatus.PAUSED,
      nextConsecutiveFailures: input.consecutiveFailures,
      nextConsecutiveSuccesses: input.consecutiveSuccesses,
      shouldCreateIncident: false,
      shouldResolveIncident: false,
      notificationEvent: null,
    };
  }

  if (input.inMaintenance) {
    return {
      nextStatus: MonitorStatus.MAINTENANCE,
      nextConsecutiveFailures: 0,
      nextConsecutiveSuccesses: 0,
      shouldCreateIncident: false,
      shouldResolveIncident: false,
      notificationEvent: null,
    };
  }

  const isFailure =
    input.checkResult !== CheckResult.SUCCESS && input.checkResult !== CheckResult.DEGRADED;

  if (isFailure) {
    const failures = input.consecutiveFailures + 1;
    if (failures >= input.failureThreshold && input.currentStatus !== MonitorStatus.DOWN) {
      return {
        nextStatus: MonitorStatus.DOWN,
        nextConsecutiveFailures: failures,
        nextConsecutiveSuccesses: 0,
        shouldCreateIncident: true,
        shouldResolveIncident: false,
        notificationEvent: NotificationEvent.MONITOR_DOWN,
      };
    }
    return {
      nextStatus: input.currentStatus === MonitorStatus.DOWN ? MonitorStatus.DOWN : input.currentStatus,
      nextConsecutiveFailures: failures,
      nextConsecutiveSuccesses: 0,
      shouldCreateIncident: false,
      shouldResolveIncident: false,
      notificationEvent: null,
    };
  }

  // Success or Degraded
  const successes = input.consecutiveSuccesses + 1;
  const targetStatus =
    input.checkResult === CheckResult.DEGRADED ? MonitorStatus.DEGRADED : MonitorStatus.UP;

  if (input.currentStatus === MonitorStatus.DOWN) {
    if (successes >= input.recoveryThreshold) {
      return {
        nextStatus: targetStatus,
        nextConsecutiveFailures: 0,
        nextConsecutiveSuccesses: successes,
        shouldCreateIncident: false,
        shouldResolveIncident: true,
        notificationEvent: NotificationEvent.MONITOR_RECOVERED,
      };
    }
    return {
      nextStatus: MonitorStatus.DOWN,
      nextConsecutiveFailures: input.consecutiveFailures,
      nextConsecutiveSuccesses: successes,
      shouldCreateIncident: false,
      shouldResolveIncident: false,
      notificationEvent: null,
    };
  }

  const becameDegraded =
    targetStatus === MonitorStatus.DEGRADED && input.currentStatus !== MonitorStatus.DEGRADED;

  return {
    nextStatus: targetStatus,
    nextConsecutiveFailures: 0,
    nextConsecutiveSuccesses: successes,
    shouldCreateIncident: false,
    shouldResolveIncident: false,
    notificationEvent: becameDegraded ? NotificationEvent.MONITOR_DEGRADED : null,
  };
}

export async function processCheckOutcome(
  monitorId: string,
  check: HttpCheckOutput,
  location: string
): Promise<void> {
  const { convexApi, getConvexClient } = await import('../convex-client');
  const convex = getConvexClient();

  const monitor = (await convex.query(convexApi.monitors.getById, { id: monitorId })) as {
    id: string;
    name: string;
    url: string;
    status: MonitorStatus;
    consecutiveFailures: number;
    consecutiveSuccesses: number;
    failureThreshold: number;
    recoveryThreshold: number;
    intervalSeconds: number;
  } | null;

  if (!monitor || monitor.status === MonitorStatus.PAUSED) {
    return;
  }

  const now = new Date();
  const maintenance = await checkActiveMaintenance(monitorId, now);

  const evalResult = evaluateMonitorThresholds({
    currentStatus: monitor.status,
    consecutiveFailures: monitor.consecutiveFailures,
    consecutiveSuccesses: monitor.consecutiveSuccesses,
    failureThreshold: monitor.failureThreshold,
    recoveryThreshold: monitor.recoveryThreshold,
    checkResult: check.result,
    inMaintenance: maintenance.inMaintenance,
  });

  const nextCheckAt = now.getTime() + monitor.intervalSeconds * 1000;

  await convex.mutation(convexApi.monitors.recordCheck, {
    monitorId,
    timestamp: now.getTime(),
    statusCode: check.statusCode ?? undefined,
    responseTimeMs: check.responseTimeMs ?? undefined,
    responseSize: check.responseSize ?? undefined,
    errorDetails: check.errorDetails ?? undefined,
    result: check.result,
    location,
    isMaintenance: maintenance.inMaintenance,
    nextStatus: evalResult.nextStatus,
    consecutiveFailures: evalResult.nextConsecutiveFailures,
    consecutiveSuccesses: evalResult.nextConsecutiveSuccesses,
    nextCheckAt,
  });

  let createdIncidentId: string | null = null;
  let resolvedIncidentId: string | null = null;

  if (evalResult.shouldCreateIncident && !maintenance.suppressAlerts) {
    const res = (await convex.mutation(convexApi.operations.createIncidentIfNoneOpen, {
      monitorId,
      title: `${monitor.name} is DOWN`,
      severity: IncidentSeverity.CRITICAL,
      cause: check.errorDetails || `Check failed with ${check.result}`,
      message: `Automated outage detected after ${evalResult.nextConsecutiveFailures} consecutive failed checks. ${check.errorDetails || ''}`.trim(),
    })) as { id: string; created: boolean };
    if (res.created) createdIncidentId = res.id;
  }

  if (evalResult.shouldResolveIncident) {
    const resolved = (await convex.mutation(convexApi.operations.resolveOpenIncidentsForMonitor, {
      monitorId,
      message: `Monitor recovered automatically after ${evalResult.nextConsecutiveSuccesses} consecutive successful checks`,
    })) as string[];
    resolvedIncidentId = resolved[0] ?? null;
  }

  if (!maintenance.suppressAlerts) {
    try {
      const queue = getNotificationQueue();
      if (evalResult.notificationEvent) {
        await queue.add('dispatch', {
          monitorId,
          incidentId: createdIncidentId || resolvedIncidentId,
          event: evalResult.notificationEvent,
          details: {
            monitorName: monitor.name,
            monitorUrl: monitor.url,
            statusCode: check.statusCode,
            responseTimeMs: check.responseTimeMs,
            errorDetails: check.errorDetails,
            timestamp: now.toISOString(),
          },
        });
      }
    } catch {
      // Redis optional when running standalone
    }
  }
}
