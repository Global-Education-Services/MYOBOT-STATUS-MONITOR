import dns from 'dns/promises';
import net from 'net';

export interface SsrfValidationResult {
  allowed: boolean;
  reason?: string;
  resolvedIp?: string;
  family?: 4 | 6;
  url?: URL;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
  '100.100.100.200',
  'fd00:ec2::254',
]);

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, octet) => ((acc << 8) + parseInt(octet, 10)) >>> 0, 0);
}

function isIpv4InCidr(ip: string, cidrBase: string, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(cidrBase) & mask);
}

export function isPrivateOrReservedIp(ip: string): boolean {
  // Strip IPv6 zone ID if present
  const cleanIp = ip.split('%')[0].toLowerCase();

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (cleanIp.startsWith('::ffff:')) {
    const mapped = cleanIp.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
  }

  if (net.isIPv4(cleanIp)) {
    const blockedCidrs: Array<[string, number]> = [
      ['0.0.0.0', 8],       // "This" network
      ['10.0.0.0', 8],      // Private RFC1918
      ['100.64.0.0', 10],   // Carrier-grade NAT RFC6598
      ['127.0.0.0', 8],     // Loopback
      ['169.254.0.0', 16],  // Link-local & Cloud metadata
      ['172.16.0.0', 12],   // Private RFC1918
      ['192.0.0.0', 24],    // IETF Protocol Assignments
      ['192.0.2.0', 24],    // TEST-NET-1
      ['192.88.99.0', 24],  // 6to4 Relay Anycast
      ['192.168.0.0', 16],  // Private RFC1918
      ['198.18.0.0', 15],   // Benchmarking
      ['198.51.100.0', 24], // TEST-NET-2
      ['203.0.113.0', 24],  // TEST-NET-3
      ['224.0.0.0', 4],     // Multicast
      ['240.0.0.0', 4],     // Reserved / Broadcast
    ];
    return blockedCidrs.some(([base, prefix]) => isIpv4InCidr(cleanIp, base, prefix));
  }

  if (net.isIPv6(cleanIp)) {
    if (cleanIp === '::' || cleanIp === '::1') return true;
    // fc00::/7 (Unique local addresses: fc00..fdff)
    if (cleanIp.startsWith('fc') || cleanIp.startsWith('fd')) return true;
    // fe80::/10 (Link-local)
    if (/^fe[89ab][0-9a-f]:/i.test(cleanIp) || cleanIp.startsWith('fe80:')) return true;
    // ff00::/8 (Multicast)
    if (cleanIp.startsWith('ff')) return true;
    return false;
  }

  return true;
}

function isExplicitlyAllowlistedInternal(hostname: string): boolean {
  if (process.env.ALLOW_INTERNAL_WORKER !== 'true') {
    return false;
  }
  const allowlistRaw = process.env.INTERNAL_MONITOR_ALLOWLIST || '';
  const allowlist = allowlistRaw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const lower = hostname.toLowerCase();
  return allowlist.some((entry) => lower === entry || lower.endsWith(`.${entry}`));
}

/**
 * Validates a target URL against SSRF rules including DNS resolution
 * to prevent DNS rebinding, private IP access, and cloud metadata access.
 */
export async function validateMonitorUrl(
  rawUrl: string,
  options: { allowInternal?: boolean; skipDns?: boolean } = {}
): Promise<SsrfValidationResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { allowed: false, reason: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { allowed: false, reason: `Unsupported protocol: ${parsed.protocol}` };
  }

  if (parsed.username || parsed.password) {
    return { allowed: false, reason: 'Embedded credentials in URL are not allowed' };
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname) {
    return { allowed: false, reason: 'Missing hostname' };
  }

  const internalApproved =
    Boolean(options.allowInternal) && isExplicitlyAllowlistedInternal(hostname);

  if (!internalApproved) {
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      return { allowed: false, reason: `Blocked internal/metadata hostname: ${hostname}` };
    }
  }

  // If hostname is already an IP literal
  if (net.isIP(hostname)) {
    if (!internalApproved && isPrivateOrReservedIp(hostname)) {
      return { allowed: false, reason: `Blocked private/reserved IP address: ${hostname}` };
    }
    return {
      allowed: true,
      resolvedIp: hostname,
      family: net.isIPv4(hostname) ? 4 : 6,
      url: parsed,
    };
  }

  if (options.skipDns) {
    return { allowed: true, url: parsed };
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      return { allowed: false, reason: `DNS resolution returned no records for ${hostname}` };
    }

    for (const record of records) {
      if (!internalApproved && isPrivateOrReservedIp(record.address)) {
        return {
          allowed: false,
          reason: `DNS resolved to blocked private/reserved IP (${record.address})`,
        };
      }
    }

    const preferred = records.find((r) => r.family === 4) ?? records[0];
    return {
      allowed: true,
      resolvedIp: preferred.address,
      family: preferred.family as 4 | 6,
      url: parsed,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'DNS lookup failed';
    return { allowed: false, reason: `DNS resolution failed: ${message}` };
  }
}
