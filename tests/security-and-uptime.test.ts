import { describe, expect, it } from 'vitest';
import { CheckResult } from '@prisma/client';
import { isPrivateOrReservedIp, validateMonitorUrl } from '../src/lib/ssrf';
import { buildUptimeBars, calculateUptimeStats } from '../src/lib/uptime';
import { decryptSecret, encryptSecret } from '../src/lib/crypto';
import { hashPassword, signSessionToken, verifyPassword, verifySessionToken } from '../src/lib/auth';

describe('Security, SSRF, Crypto & Uptime Calculations', () => {
  it('blocks private IPv4, IPv6, localhost, and cloud metadata IPs', async () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.5.4')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);

    const localCheck = await validateMonitorUrl('http://localhost:3000/api/health');
    expect(localCheck.allowed).toBe(false);

    const metaCheck = await validateMonitorUrl('http://169.254.169.254/latest/meta-data/');
    expect(metaCheck.allowed).toBe(false);

    const ftpCheck = await validateMonitorUrl('ftp://example.com/file');
    expect(ftpCheck.allowed).toBe(false);
  });

  it('encrypts and decrypts notification credentials with AES-256-GCM', () => {
    const secret = { botToken: '12345:ABCDEF', chatId: '-100999' };
    const encrypted = encryptSecret(secret);
    expect(encrypted).not.toContain('12345:ABCDEF');
    const decrypted = decryptSecret<typeof secret>(encrypted);
    expect(decrypted).toEqual(secret);
  });

  it('hashes passwords and signs/verifies JWT sessions', async () => {
    const hash = await hashPassword('SuperSecure!2026');
    expect(await verifyPassword('SuperSecure!2026', hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);

    const token = await signSessionToken({
      userId: 'u1',
      email: 'admin@myobot.local',
      name: 'Admin',
      role: 'ADMIN',
    });
    const session = await verifySessionToken(token);
    expect(session?.email).toBe('admin@myobot.local');
    expect(session?.role).toBe('ADMIN');
  });

  it('calculates uptime percentage separating maintenance from unplanned downtime', () => {
    const now = Date.now();
    const checks = [
      { timestamp: new Date(now - 300_000), result: CheckResult.SUCCESS, responseTimeMs: 100, isMaintenance: false },
      { timestamp: new Date(now - 240_000), result: CheckResult.SUCCESS, responseTimeMs: 200, isMaintenance: false },
      { timestamp: new Date(now - 180_000), result: CheckResult.FAILED, responseTimeMs: 0, isMaintenance: true },
      { timestamp: new Date(now - 120_000), result: CheckResult.FAILED, responseTimeMs: 0, isMaintenance: false },
      { timestamp: new Date(now - 60_000), result: CheckResult.SUCCESS, responseTimeMs: 150, isMaintenance: false },
    ];

    const stats = calculateUptimeStats(checks, 60);
    // 3 successful out of 4 non-maintenance checks = 75%
    expect(stats.uptimePercentage).toBe(75);
    expect(stats.downtimePercentage).toBe(25);
    expect(stats.totalDowntimeSeconds).toBe(60);
    expect(stats.maintenanceSeconds).toBe(60);
    expect(stats.avgResponseTimeMs).toBe(113); // (100+200+0+150)/4 = 112.5 -> 113

    const bars = buildUptimeBars(checks, new Date(now - 360_000), new Date(now), 6);
    expect(bars).toHaveLength(6);
  });
});
