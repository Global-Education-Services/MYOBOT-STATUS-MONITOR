import http from 'http';
import https from 'https';
import { CheckResult, HttpMethod } from '@prisma/client';
import { validateMonitorUrl } from '../ssrf';

export interface HttpCheckInput {
  url: string;
  method: HttpMethod;
  timeoutMs: number;
  expectedStatusCode: number;
  expectedKeyword?: string | null;
  headers?: Record<string, string> | null;
  body?: string | null;
  followRedirects: boolean;
  verifySsl: boolean;
  responseThresholdMs: number;
  allowInternal?: boolean;
}

export interface HttpCheckOutput {
  result: CheckResult;
  statusCode: number | null;
  responseTimeMs: number;
  responseSize: number;
  errorDetails: string | null;
}

const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2MB cap for keyword scanning

async function performSingleRequest(
  targetUrl: URL,
  resolvedIp: string,
  family: 4 | 6,
  input: HttpCheckInput,
  methodOverride?: HttpMethod
): Promise<{
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  bodyText: string;
  bodySize: number;
}> {
  return new Promise((resolve, reject) => {
    const isHttps = targetUrl.protocol === 'https:';
    const lib = isHttps ? https : http;
    const method = methodOverride ?? input.method;
    const port = targetUrl.port ? parseInt(targetUrl.port, 10) : isHttps ? 443 : 80;

    const reqHeaders: Record<string, string> = {
      'User-Agent': 'MYOBOT-Status-Monitor/1.0 (+https://myobot.local)',
      Accept: '*/*',
      Host: targetUrl.host,
      ...(input.headers || {}),
    };

    const payload = method === 'POST' && input.body ? input.body : undefined;
    if (payload && !reqHeaders['Content-Length'] && !reqHeaders['content-length']) {
      reqHeaders['Content-Length'] = String(Buffer.byteLength(payload, 'utf8'));
    }

    const req = lib.request(
      {
        host: resolvedIp,
        port,
        family,
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method,
        headers: reqHeaders,
        timeout: input.timeoutMs,
        ...(isHttps
          ? {
              servername: targetUrl.hostname,
              rejectUnauthorized: input.verifySsl,
            }
          : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let capturedBytes = 0;

        res.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (capturedBytes < MAX_BODY_BYTES) {
            const remaining = MAX_BODY_BYTES - capturedBytes;
            chunks.push(chunk.subarray(0, remaining));
            capturedBytes += Math.min(chunk.length, remaining);
          }
        });

        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: res.headers,
            bodyText: Buffer.concat(chunks).toString('utf8'),
            bodySize: totalBytes,
          });
        });

        res.on('error', reject);
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${input.timeoutMs}ms`));
    });

    req.on('error', reject);

    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

export async function executeHttpCheck(input: HttpCheckInput): Promise<HttpCheckOutput> {
  const startNs = process.hrtime.bigint();
  let currentUrl = input.url;
  let currentMethod = input.method;
  let redirectCount = 0;

  try {
    while (true) {
      const validation = await validateMonitorUrl(currentUrl, {
        allowInternal: input.allowInternal,
      });

      if (!validation.allowed || !validation.url || !validation.resolvedIp) {
        const elapsedMs = Number((process.hrtime.bigint() - startNs) / BigInt(1_000_000));
        return {
          result: CheckResult.SSRF_BLOCKED,
          statusCode: null,
          responseTimeMs: elapsedMs,
          responseSize: 0,
          errorDetails: validation.reason || 'Blocked by SSRF protection',
        };
      }

      const res = await performSingleRequest(
        validation.url,
        validation.resolvedIp,
        validation.family ?? 4,
        input,
        currentMethod
      );

      // Handle redirects securely (re-validating every Location target)
      if (
        input.followRedirects &&
        [301, 302, 303, 307, 308].includes(res.statusCode) &&
        res.headers.location
      ) {
        redirectCount++;
        if (redirectCount > MAX_REDIRECTS) {
          const elapsedMs = Number((process.hrtime.bigint() - startNs) / BigInt(1_000_000));
          return {
            result: CheckResult.FAILED,
            statusCode: res.statusCode,
            responseTimeMs: elapsedMs,
            responseSize: res.bodySize,
            errorDetails: `Exceeded maximum redirects (${MAX_REDIRECTS})`,
          };
        }

        const nextUrl = new URL(res.headers.location, validation.url).toString();
        currentUrl = nextUrl;
        if (res.statusCode === 303 && currentMethod === 'POST') {
          currentMethod = 'GET';
        }
        continue;
      }

      const elapsedMs = Math.max(
        1,
        Number((process.hrtime.bigint() - startNs) / BigInt(1_000_000))
      );

      if (res.statusCode !== input.expectedStatusCode) {
        return {
          result: CheckResult.STATUS_MISMATCH,
          statusCode: res.statusCode,
          responseTimeMs: elapsedMs,
          responseSize: res.bodySize,
          errorDetails: `Expected HTTP ${input.expectedStatusCode}, received HTTP ${res.statusCode}`,
        };
      }

      if (input.expectedKeyword && input.expectedKeyword.trim().length > 0) {
        if (!res.bodyText.includes(input.expectedKeyword)) {
          return {
            result: CheckResult.KEYWORD_MISMATCH,
            statusCode: res.statusCode,
            responseTimeMs: elapsedMs,
            responseSize: res.bodySize,
            errorDetails: `Expected keyword "${input.expectedKeyword}" not found in response body`,
          };
        }
      }

      if (elapsedMs > input.responseThresholdMs) {
        return {
          result: CheckResult.DEGRADED,
          statusCode: res.statusCode,
          responseTimeMs: elapsedMs,
          responseSize: res.bodySize,
          errorDetails: `Response time ${elapsedMs}ms exceeded threshold ${input.responseThresholdMs}ms`,
        };
      }

      return {
        result: CheckResult.SUCCESS,
        statusCode: res.statusCode,
        responseTimeMs: elapsedMs,
        responseSize: res.bodySize,
        errorDetails: null,
      };
    }
  } catch (err) {
    const elapsedMs = Math.max(1, Number((process.hrtime.bigint() - startNs) / BigInt(1_000_000)));
    const message = err instanceof Error ? err.message : String(err);
    const lower = message.toLowerCase();

    if (lower.includes('timed out') || lower.includes('etimedout')) {
      return {
        result: CheckResult.TIMEOUT,
        statusCode: null,
        responseTimeMs: elapsedMs,
        responseSize: 0,
        errorDetails: message,
      };
    }

    if (
      lower.includes('cert') ||
      lower.includes('ssl') ||
      lower.includes('tls') ||
      lower.includes('self-signed') ||
      lower.includes('unable to verify')
    ) {
      return {
        result: CheckResult.SSL_ERROR,
        statusCode: null,
        responseTimeMs: elapsedMs,
        responseSize: 0,
        errorDetails: message,
      };
    }

    return {
      result: CheckResult.FAILED,
      statusCode: null,
      responseTimeMs: elapsedMs,
      responseSize: 0,
      errorDetails: message,
    };
  }
}
