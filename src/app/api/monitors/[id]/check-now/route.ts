import { NextRequest, NextResponse } from 'next/server';
import { RoleType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth, verifyCsrfOrigin } from '@/lib/auth';
import { executeHttpCheck } from '@/lib/monitoring/http-checker';
import { processCheckOutcome } from '@/lib/monitoring/incident-engine';
import { inspectSslCertificate } from '@/lib/monitoring/ssl-checker';
import { inspectDomainExpiry } from '@/lib/monitoring/domain-checker';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const auth = await requireAuth(req, [RoleType.ADMIN, RoleType.MANAGER]);
  if ('error' in auth) return auth.error;

  const monitor = await prisma.monitor.findUnique({ where: { id: params.id } });
  if (!monitor) {
    return NextResponse.json({ error: 'Monitor not found' }, { status: 404 });
  }

  const checkOutput = await executeHttpCheck({
    url: monitor.url,
    method: monitor.method,
    timeoutMs: monitor.timeoutMs,
    expectedStatusCode: monitor.expectedStatusCode,
    expectedKeyword: monitor.expectedKeyword,
    headers: (monitor.headers as Record<string, string> | null) ?? null,
    body: monitor.body,
    followRedirects: monitor.followRedirects,
    verifySsl: monitor.verifySsl,
    responseThresholdMs: monitor.responseThresholdMs,
    allowInternal: monitor.allowInternal,
  });

  await processCheckOutcome(monitor.id, checkOutput, process.env.MONITOR_LOCATION || 'Primary-DC');

  // Also refresh SSL & Domain on manual check
  if (monitor.url.startsWith('https://')) {
    const ssl = await inspectSslCertificate(monitor.url, { allowInternal: monitor.allowInternal });
    await prisma.sslCertificate.upsert({
      where: { monitorId: monitor.id },
      create: {
        monitorId: monitor.id,
        isValid: ssl.isValid,
        hostnameVerified: ssl.hostnameVerified,
        issuer: ssl.issuer,
        subject: ssl.subject,
        validFrom: ssl.validFrom,
        expiresAt: ssl.expiresAt,
        daysRemaining: ssl.daysRemaining,
        serialNumber: ssl.serialNumber,
        fingerprint256: ssl.fingerprint256,
        chain: JSON.parse(JSON.stringify(ssl.chain)),
        errorDetails: ssl.errorDetails,
        lastCheckedAt: new Date(),
      },
      update: {
        isValid: ssl.isValid,
        hostnameVerified: ssl.hostnameVerified,
        issuer: ssl.issuer,
        subject: ssl.subject,
        validFrom: ssl.validFrom,
        expiresAt: ssl.expiresAt,
        daysRemaining: ssl.daysRemaining,
        serialNumber: ssl.serialNumber,
        fingerprint256: ssl.fingerprint256,
        chain: JSON.parse(JSON.stringify(ssl.chain)),
        errorDetails: ssl.errorDetails,
        lastCheckedAt: new Date(),
      },
    });
  }

  const dom = await inspectDomainExpiry(monitor.url);
  await prisma.domain.upsert({
    where: { monitorId: monitor.id },
    create: {
      monitorId: monitor.id,
      domainName: dom.domainName,
      registrar: dom.registrar,
      expiresAt: dom.expiresAt,
      daysRemaining: dom.daysRemaining,
      registrationStatus: dom.registrationStatus,
      verificationStatus: dom.verificationStatus,
      lookupSource: dom.lookupSource,
      rawSummary: dom.rawSummary ? JSON.parse(JSON.stringify(dom.rawSummary)) : undefined,
      errorDetails: dom.errorDetails,
      lastCheckedAt: new Date(),
    },
    update: {
      domainName: dom.domainName,
      registrar: dom.registrar,
      expiresAt: dom.expiresAt,
      daysRemaining: dom.daysRemaining,
      registrationStatus: dom.registrationStatus,
      verificationStatus: dom.verificationStatus,
      lookupSource: dom.lookupSource,
      rawSummary: dom.rawSummary ? JSON.parse(JSON.stringify(dom.rawSummary)) : undefined,
      errorDetails: dom.errorDetails,
      lastCheckedAt: new Date(),
    },
  });

  return NextResponse.json({ check: checkOutput });
}
