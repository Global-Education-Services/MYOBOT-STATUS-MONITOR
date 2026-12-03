import tls from 'tls';
import { validateMonitorUrl } from '../ssrf';

export interface SslChainEntry {
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
}

export interface SslInspectionResult {
  isValid: boolean;
  hostnameVerified: boolean;
  issuer: string | null;
  subject: string | null;
  validFrom: Date | null;
  expiresAt: Date | null;
  daysRemaining: number | null;
  serialNumber: string | null;
  fingerprint256: string | null;
  chain: SslChainEntry[];
  errorDetails: string | null;
}

function formatDn(dn: tls.PeerCertificate['subject'] | undefined): string {
  if (!dn) return 'Unknown';
  const parts: string[] = [];
  if (dn.CN) parts.push(`CN=${dn.CN}`);
  if (dn.O) parts.push(`O=${dn.O}`);
  if (dn.C) parts.push(`C=${dn.C}`);
  return parts.join(', ') || 'Unknown';
}

export async function inspectSslCertificate(
  rawUrl: string,
  options: { allowInternal?: boolean; timeoutMs?: number } = {}
): Promise<SslInspectionResult> {
  const validation = await validateMonitorUrl(rawUrl, {
    allowInternal: options.allowInternal,
  });

  if (!validation.allowed || !validation.url || !validation.resolvedIp) {
    return {
      isValid: false,
      hostnameVerified: false,
      issuer: null,
      subject: null,
      validFrom: null,
      expiresAt: null,
      daysRemaining: null,
      serialNumber: null,
      fingerprint256: null,
      chain: [],
      errorDetails: validation.reason || 'SSRF protection blocked SSL inspection',
    };
  }

  if (validation.url.protocol !== 'https:') {
    return {
      isValid: false,
      hostnameVerified: false,
      issuer: null,
      subject: null,
      validFrom: null,
      expiresAt: null,
      daysRemaining: null,
      serialNumber: null,
      fingerprint256: null,
      chain: [],
      errorDetails: 'Monitor URL is not HTTPS',
    };
  }

  const port = validation.url.port ? parseInt(validation.url.port, 10) : 443;
  const hostname = validation.url.hostname;
  const timeoutMs = options.timeoutMs ?? 8000;

  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: validation.resolvedIp,
        port,
        servername: hostname,
        rejectUnauthorized: false, // We inspect authorizationError manually
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(true);
          if (!cert || Object.keys(cert).length === 0) {
            socket.destroy();
            resolve({
              isValid: false,
              hostnameVerified: false,
              issuer: null,
              subject: null,
              validFrom: null,
              expiresAt: null,
              daysRemaining: null,
              serialNumber: null,
              fingerprint256: null,
              chain: [],
              errorDetails: 'No peer certificate presented',
            });
            return;
          }

          const authError = socket.authorizationError;
          const hostnameErr = tls.checkServerIdentity(hostname, cert);
          const validFrom = cert.valid_from ? new Date(cert.valid_from) : null;
          const expiresAt = cert.valid_to ? new Date(cert.valid_to) : null;
          const now = Date.now();
          const daysRemaining = expiresAt
            ? Math.floor((expiresAt.getTime() - now) / (1000 * 60 * 60 * 24))
            : null;

          const chain: SslChainEntry[] = [];
          let current: tls.DetailedPeerCertificate | undefined = cert;
          const seen = new Set<string>();
          while (current && !seen.has(current.fingerprint256 || current.serialNumber || '')) {
            seen.add(current.fingerprint256 || current.serialNumber || '');
            chain.push({
              subject: formatDn(current.subject),
              issuer: formatDn(current.issuer),
              validFrom: current.valid_from || '',
              validTo: current.valid_to || '',
            });
            if (current.issuerCertificate && current.issuerCertificate !== current) {
              current = current.issuerCertificate;
            } else {
              break;
            }
          }

          const notExpired = expiresAt ? expiresAt.getTime() > now : false;
          const isValid = socket.authorized && !hostnameErr && notExpired;

          socket.destroy();
          resolve({
            isValid,
            hostnameVerified: !hostnameErr,
            issuer: formatDn(cert.issuer),
            subject: formatDn(cert.subject),
            validFrom,
            expiresAt,
            daysRemaining,
            serialNumber: cert.serialNumber || null,
            fingerprint256: cert.fingerprint256 || null,
            chain,
            errorDetails: authError
              ? String(authError)
              : hostnameErr
                ? hostnameErr.message
                : !notExpired
                  ? 'Certificate has expired'
                  : null,
          });
        } catch (err) {
          socket.destroy();
          resolve({
            isValid: false,
            hostnameVerified: false,
            issuer: null,
            subject: null,
            validFrom: null,
            expiresAt: null,
            daysRemaining: null,
            serialNumber: null,
            fingerprint256: null,
            chain: [],
            errorDetails: err instanceof Error ? err.message : 'SSL inspection error',
          });
        }
      }
    );

    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      resolve({
        isValid: false,
        hostnameVerified: false,
        issuer: null,
        subject: null,
        validFrom: null,
        expiresAt: null,
        daysRemaining: null,
        serialNumber: null,
        fingerprint256: null,
        chain: [],
        errorDetails: `TLS handshake timed out after ${timeoutMs}ms`,
      });
    });

    socket.on('error', (err) => {
      resolve({
        isValid: false,
        hostnameVerified: false,
        issuer: null,
        subject: null,
        validFrom: null,
        expiresAt: null,
        daysRemaining: null,
        serialNumber: null,
        fingerprint256: null,
        chain: [],
        errorDetails: err.message,
      });
    });
  });
}

export const SSL_WARNING_THRESHOLDS = [30, 15, 7, 3, 1] as const;

export function getTriggeredSslWarningThreshold(
  daysRemaining: number | null,
  lastWarnedDays: number | null
): number | null {
  if (daysRemaining === null) return null;
  for (const threshold of [...SSL_WARNING_THRESHOLDS].reverse()) {
    // Check smallest matching threshold (1, 3, 7, 15, 30)
    if (daysRemaining <= threshold) {
      if (lastWarnedDays === null || threshold < lastWarnedDays) {
        return threshold;
      }
      return null;
    }
  }
  return null;
}
