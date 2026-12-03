import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CheckResult, HttpMethod, MonitorStatus, NotificationChannelType, NotificationEvent } from '@prisma/client';
import { executeHttpCheck } from '../src/lib/monitoring/http-checker';
import { evaluateMonitorThresholds, isWindowActiveAt } from '../src/lib/monitoring/incident-engine';
import { getTriggeredSslWarningThreshold } from '../src/lib/monitoring/ssl-checker';
import { extractRootDomain, parseWhoisResponse } from '../src/lib/monitoring/domain-checker';
import { deliverToChannel } from '../src/lib/monitoring/notifier';
import { encryptSecret } from '../src/lib/crypto';

describe('MYOBOT Monitoring Engine - All 12 Scenarios', () => {
  let server: http.Server;
  let port: number;
  let mode: 'ok' | '500' | '404' | 'slow' | 'missing-keyword' | 'redirect-ssrf' = 'ok';

  beforeAll(async () => {
    process.env.ALLOW_INTERNAL_WORKER = 'true';
    process.env.INTERNAL_MONITOR_ALLOWLIST = '127.0.0.1,localhost';

    server = http.createServer((req, res) => {
      if (mode === '500') {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
        return;
      }
      if (mode === '404') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
        return;
      }
      if (mode === 'slow') {
        setTimeout(() => {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end('MYOBOT_OK');
        }, 120);
        return;
      }
      if (mode === 'missing-keyword') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('Welcome to maintenance page');
        return;
      }
      if (mode === 'redirect-ssrf') {
        res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('MYOBOT_OK');
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('Scenario 1: Website responds successfully', async () => {
    mode = 'ok';
    const res = await executeHttpCheck({
      url: `http://127.0.0.1:${port}/health`,
      method: HttpMethod.GET,
      timeoutMs: 3000,
      expectedStatusCode: 200,
      expectedKeyword: 'MYOBOT_OK',
      followRedirects: true,
      verifySsl: false,
      responseThresholdMs: 1000,
      allowInternal: true,
    });
    expect(res.result).toBe(CheckResult.SUCCESS);
    expect(res.statusCode).toBe(200);
    expect(res.responseSize).toBeGreaterThan(0);
  });

  it('Scenario 2: Website becomes unavailable and triggers incident after failure threshold', async () => {
    const deadRes = await executeHttpCheck({
      url: `http://127.0.0.1:59999/down`,
      method: HttpMethod.GET,
      timeoutMs: 1500,
      expectedStatusCode: 200,
      followRedirects: true,
      verifySsl: false,
      responseThresholdMs: 1000,
      allowInternal: true,
    });
    expect(deadRes.result).toBe(CheckResult.FAILED);

    // 1st failure: should NOT immediately create incident when threshold is 3
    const eval1 = evaluateMonitorThresholds({
      currentStatus: MonitorStatus.UP,
      consecutiveFailures: 0,
      consecutiveSuccesses: 0,
      failureThreshold: 3,
      recoveryThreshold: 2,
      checkResult: CheckResult.FAILED,
      inMaintenance: false,
    });
    expect(eval1.shouldCreateIncident).toBe(false);
    expect(eval1.nextStatus).toBe(MonitorStatus.UP);

    // 3rd failure: triggers DOWN + incident creation
    const eval3 = evaluateMonitorThresholds({
      currentStatus: MonitorStatus.UP,
      consecutiveFailures: 2,
      consecutiveSuccesses: 0,
      failureThreshold: 3,
      recoveryThreshold: 2,
      checkResult: CheckResult.FAILED,
      inMaintenance: false,
    });
    expect(eval3.shouldCreateIncident).toBe(true);
    expect(eval3.nextStatus).toBe(MonitorStatus.DOWN);
    expect(eval3.notificationEvent).toBe(NotificationEvent.MONITOR_DOWN);
  });

  it('Scenario 3: Website recovers after recovery threshold', () => {
    const rec1 = evaluateMonitorThresholds({
      currentStatus: MonitorStatus.DOWN,
      consecutiveFailures: 3,
      consecutiveSuccesses: 0,
      failureThreshold: 3,
      recoveryThreshold: 2,
      checkResult: CheckResult.SUCCESS,
      inMaintenance: false,
    });
    expect(rec1.shouldResolveIncident).toBe(false);
    expect(rec1.nextStatus).toBe(MonitorStatus.DOWN);

    const rec2 = evaluateMonitorThresholds({
      currentStatus: MonitorStatus.DOWN,
      consecutiveFailures: 3,
      consecutiveSuccesses: 1,
      failureThreshold: 3,
      recoveryThreshold: 2,
      checkResult: CheckResult.SUCCESS,
      inMaintenance: false,
    });
    expect(rec2.shouldResolveIncident).toBe(true);
    expect(rec2.nextStatus).toBe(MonitorStatus.UP);
    expect(rec2.notificationEvent).toBe(NotificationEvent.MONITOR_RECOVERED);
  });

  it('Scenario 4: Website returns HTTP 500', async () => {
    mode = '500';
    const res = await executeHttpCheck({
      url: `http://127.0.0.1:${port}/`,
      method: HttpMethod.GET,
      timeoutMs: 3000,
      expectedStatusCode: 200,
      followRedirects: true,
      verifySsl: false,
      responseThresholdMs: 1000,
      allowInternal: true,
    });
    expect(res.result).toBe(CheckResult.STATUS_MISMATCH);
    expect(res.statusCode).toBe(500);
  });

  it('Scenario 5: Website returns HTTP 404 unexpectedly', async () => {
    mode = '404';
    const res = await executeHttpCheck({
      url: `http://127.0.0.1:${port}/missing`,
      method: HttpMethod.GET,
      timeoutMs: 3000,
      expectedStatusCode: 200,
      followRedirects: true,
      verifySsl: false,
      responseThresholdMs: 1000,
      allowInternal: true,
    });
    expect(res.result).toBe(CheckResult.STATUS_MISMATCH);
    expect(res.statusCode).toBe(404);
  });

  it('Scenario 6: Response time exceeds threshold -> DEGRADED', async () => {
    mode = 'slow';
    const res = await executeHttpCheck({
      url: `http://127.0.0.1:${port}/slow`,
      method: HttpMethod.GET,
      timeoutMs: 3000,
      expectedStatusCode: 200,
      followRedirects: true,
      verifySsl: false,
      responseThresholdMs: 50,
      allowInternal: true,
    });
    expect(res.result).toBe(CheckResult.DEGRADED);
    expect(res.responseTimeMs).toBeGreaterThanOrEqual(50);
  });

  it('Scenario 7: Expected keyword is missing -> KEYWORD_MISMATCH', async () => {
    mode = 'missing-keyword';
    const res = await executeHttpCheck({
      url: `http://127.0.0.1:${port}/`,
      method: HttpMethod.GET,
      timeoutMs: 3000,
      expectedStatusCode: 200,
      expectedKeyword: 'MYOBOT_OK',
      followRedirects: true,
      verifySsl: false,
      responseThresholdMs: 1000,
      allowInternal: true,
    });
    expect(res.result).toBe(CheckResult.KEYWORD_MISMATCH);
  });

  it('Scenario 8: SSL certificate expiry warning thresholds (30, 15, 7, 3, 1)', () => {
    expect(getTriggeredSslWarningThreshold(29, null)).toBe(30);
    expect(getTriggeredSslWarningThreshold(14, 30)).toBe(15);
    expect(getTriggeredSslWarningThreshold(14, 15)).toBeNull();
    expect(getTriggeredSslWarningThreshold(1, 3)).toBe(1);
    expect(getTriggeredSslWarningThreshold(45, null)).toBeNull();
  });

  it('Scenario 9: Domain approaches expiry & unverifiable domain handling', () => {
    expect(extractRootDomain('https://api.status.example.com/health')).toBe('example.com');
    const parsed = parseWhoisResponse(
      'example.com',
      'Registrar: Example Registrar LLC\nRegistry Expiry Date: 2027-05-01T00:00:00Z\nDomain Status: clientTransferProhibited'
    );
    expect(parsed.verificationStatus).toBe('VERIFIED');
    expect(parsed.registrar).toBe('Example Registrar LLC');
    expect(parsed.expiresAt?.toISOString()).toBe('2027-05-01T00:00:00.000Z');

    const unverifiable = parseWhoisResponse('example.xyz', 'REDACTED FOR PRIVACY');
    expect(unverifiable.verificationStatus).toBe('UNVERIFIABLE');
    expect(unverifiable.expiresAt).toBeNull();
  });

  it('Scenario 10: Notification delivery failure is captured cleanly for retry', async () => {
    const encrypted = encryptSecret({
      url: 'http://169.254.169.254/latest/meta-data/',
    });
    const outcome = await deliverToChannel(
      {
        id: 'ch-1',
        name: 'Bad Webhook',
        type: NotificationChannelType.WEBHOOK,
        encryptedConfig: encrypted,
      },
      {
        event: NotificationEvent.MONITOR_DOWN,
        details: { monitorName: 'Test', monitorUrl: 'https://example.com' },
      }
    );
    expect(outcome.success).toBe(false);
    expect(outcome.error).toContain('SSRF');
  });

  it('Scenario 11: Maintenance window suppresses outage alerts and sets MAINTENANCE status', () => {
    const now = new Date('2026-12-02T10:30:00Z');
    const active = isWindowActiveAt(
      {
        startTime: new Date('2026-12-02T10:00:00Z'),
        endTime: new Date('2026-12-02T11:00:00Z'),
        isRecurring: false,
        recurrenceRule: null,
        isActive: true,
      },
      now
    );
    expect(active).toBe(true);

    const evalMaint = evaluateMonitorThresholds({
      currentStatus: MonitorStatus.UP,
      consecutiveFailures: 0,
      consecutiveSuccesses: 0,
      failureThreshold: 1,
      recoveryThreshold: 1,
      checkResult: CheckResult.FAILED,
      inMaintenance: true,
    });
    expect(evalMaint.nextStatus).toBe(MonitorStatus.MAINTENANCE);
    expect(evalMaint.shouldCreateIncident).toBe(false);
    expect(evalMaint.notificationEvent).toBeNull();
  });

  it('Scenario 12: Redirect to cloud metadata endpoint is blocked even when internal target is allowed', async () => {
    mode = 'redirect-ssrf';
    const res = await executeHttpCheck({
      url: `http://127.0.0.1:${port}/redirect`,
      method: HttpMethod.GET,
      timeoutMs: 3000,
      expectedStatusCode: 200,
      followRedirects: true,
      verifySsl: false,
      responseThresholdMs: 1000,
      allowInternal: true,
    });
    expect(res.result).toBe(CheckResult.SSRF_BLOCKED);
  });
});
