import net from 'net';

export interface DomainExpiryResult {
  domainName: string;
  registrar: string | null;
  expiresAt: Date | null;
  daysRemaining: number | null;
  registrationStatus: string | null;
  verificationStatus: 'VERIFIED' | 'UNVERIFIABLE' | 'ERROR';
  lookupSource: 'RDAP' | 'WHOIS' | null;
  rawSummary: Record<string, unknown> | null;
  errorDetails: string | null;
}

/**
 * Extracts the registrable domain (e.g. sub.example.com -> example.com).
 */
export function extractRootDomain(rawUrlOrHost: string): string {
  let hostname = rawUrlOrHost;
  try {
    if (rawUrlOrHost.includes('://')) {
      hostname = new URL(rawUrlOrHost).hostname;
    }
  } catch {
    // Use as-is
  }
  hostname = hostname.toLowerCase().replace(/\.$/, '');
  if (net.isIP(hostname)) return hostname;

  const parts = hostname.split('.');
  if (parts.length <= 2) return hostname;

  // Handle common 2-level TLDs (co.uk, com.au, org.uk, etc.)
  const lastTwo = parts.slice(-2).join('.');
  const twoLevelTlds = new Set(['co.uk', 'org.uk', 'ac.uk', 'com.au', 'net.au', 'co.jp', 'com.br']);
  if (twoLevelTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

async function queryRdap(domain: string): Promise<DomainExpiryResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      headers: { Accept: 'application/rdap+json, application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
      status?: string[];
      entities?: Array<{
        roles?: string[];
        vcardArray?: [string, Array<[string, Record<string, unknown>, string, string]>];
      }>;
    };

    const expEvent = data.events?.find((e) => e.eventAction === 'expiration');
    const expiresAt = expEvent?.eventDate ? new Date(expEvent.eventDate) : null;
    const daysRemaining =
      expiresAt && !isNaN(expiresAt.getTime())
        ? Math.floor((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
        : null;

    let registrar: string | null = null;
    const registrarEntity = data.entities?.find((e) => e.roles?.includes('registrar'));
    if (registrarEntity?.vcardArray?.[1]) {
      const fnEntry = registrarEntity.vcardArray[1].find((item) => item[0] === 'fn');
      if (fnEntry && typeof fnEntry[3] === 'string') {
        registrar = fnEntry[3];
      }
    }

    const registrationStatus = data.status?.join(', ') || null;

    if (!expiresAt || isNaN(expiresAt.getTime())) {
      return {
        domainName: domain,
        registrar,
        expiresAt: null,
        daysRemaining: null,
        registrationStatus,
        verificationStatus: 'UNVERIFIABLE',
        lookupSource: 'RDAP',
        rawSummary: { status: data.status, registrar },
        errorDetails: 'RDAP response did not include an expiration date',
      };
    }

    return {
      domainName: domain,
      registrar,
      expiresAt,
      daysRemaining,
      registrationStatus,
      verificationStatus: 'VERIFIED',
      lookupSource: 'RDAP',
      rawSummary: { status: data.status, registrar, eventDate: expEvent?.eventDate },
      errorDetails: null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function tcpWhoisQuery(server: string, query: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: server, port: 43, timeout: 6000 }, () => {
      socket.write(`${query}\r\n`);
    });
    let data = '';
    socket.on('data', (chunk) => {
      data += chunk.toString('utf8');
    });
    socket.on('end', () => resolve(data));
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error(`WHOIS timeout from ${server}`));
    });
    socket.on('error', reject);
  });
}

export function parseWhoisResponse(domain: string, raw: string): DomainExpiryResult {
  const expiryRegex =
    /(?:Registry Expiry Date|Registrar Registration Expiration Date|Expiration Date|Expiry Date|paid-till|Expires on):\s*(.+)/i;
  const registrarRegex = /(?:Registrar|Sponsoring Registrar):\s*(.+)/i;
  const statusRegex = /(?:Domain Status|Status):\s*(.+)/i;

  const expiryMatch = raw.match(expiryRegex);
  const registrarMatch = raw.match(registrarRegex);
  const statusMatch = raw.match(statusRegex);

  const registrar = registrarMatch ? registrarMatch[1].trim() : null;
  const registrationStatus = statusMatch ? statusMatch[1].trim().split(' ')[0] : null;
  const expiresAt = expiryMatch ? new Date(expiryMatch[1].trim()) : null;

  if (!expiresAt || isNaN(expiresAt.getTime())) {
    return {
      domainName: domain,
      registrar,
      expiresAt: null,
      daysRemaining: null,
      registrationStatus,
      verificationStatus: 'UNVERIFIABLE',
      lookupSource: 'WHOIS',
      rawSummary: { registrar, registrationStatus },
      errorDetails: 'Expiration date not found or redacted in WHOIS response',
    };
  }

  const daysRemaining = Math.floor((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  return {
    domainName: domain,
    registrar,
    expiresAt,
    daysRemaining,
    registrationStatus,
    verificationStatus: 'VERIFIED',
    lookupSource: 'WHOIS',
    rawSummary: { registrar, registrationStatus, rawExpiry: expiryMatch?.[1].trim() },
    errorDetails: null,
  };
}

export async function inspectDomainExpiry(rawUrl: string): Promise<DomainExpiryResult> {
  const domain = extractRootDomain(rawUrl);

  if (net.isIP(domain) || domain === 'localhost' || !domain.includes('.')) {
    return {
      domainName: domain,
      registrar: null,
      expiresAt: null,
      daysRemaining: null,
      registrationStatus: null,
      verificationStatus: 'UNVERIFIABLE',
      lookupSource: null,
      rawSummary: null,
      errorDetails: 'Target is an IP address or local hostname without public domain registration',
    };
  }

  // 1. Try RDAP first
  const rdapResult = await queryRdap(domain);
  if (rdapResult && rdapResult.verificationStatus === 'VERIFIED') {
    return rdapResult;
  }

  // 2. Fallback to WHOIS via IANA referral
  try {
    const ianaRaw = await tcpWhoisQuery('whois.iana.org', domain);
    const referMatch = ianaRaw.match(/refer:\s*(\S+)/i);
    if (referMatch) {
      const whoisServer = referMatch[1].trim();
      const whoisRaw = await tcpWhoisQuery(whoisServer, domain);
      return parseWhoisResponse(domain, whoisRaw);
    }
  } catch (err) {
    return {
      domainName: domain,
      registrar: rdapResult?.registrar ?? null,
      expiresAt: null,
      daysRemaining: null,
      registrationStatus: rdapResult?.registrationStatus ?? null,
      verificationStatus: 'UNVERIFIABLE',
      lookupSource: rdapResult?.lookupSource ?? null,
      rawSummary: null,
      errorDetails: err instanceof Error ? err.message : 'Domain expiry lookup failed',
    };
  }

  return (
    rdapResult ?? {
      domainName: domain,
      registrar: null,
      expiresAt: null,
      daysRemaining: null,
      registrationStatus: null,
      verificationStatus: 'UNVERIFIABLE',
      lookupSource: null,
      rawSummary: null,
      errorDetails: 'Domain expiry information could not be verified',
    }
  );
}
