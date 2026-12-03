'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Globe } from 'lucide-react';
import { SidebarShell } from '@/components/SidebarShell';
import { Card, StatusBadge } from '@/components/ui';

interface DomainItem {
  id: string;
  domainName: string;
  registrar: string | null;
  expiresAt: string | null;
  daysRemaining: number | null;
  registrationStatus: string | null;
  verificationStatus: string;
  lookupSource: string | null;
  errorDetails: string | null;
  monitor: { id: string; name: string };
}

export default function DomainsPage() {
  const [domains, setDomains] = useState<DomainItem[]>([]);

  useEffect(() => {
    fetch('/api/domains')
      .then((r) => (r.ok ? r.json() : { domains: [] }))
      .then((d) => setDomains(d.domains || []));
  }, []);

  return (
    <SidebarShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Domain Expiry</h1>
          <p className="text-sm text-muted-foreground">
            WHOIS &amp; RDAP domain registration monitoring and renewal reminders
          </p>
        </div>

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Domain</th>
                  <th className="px-4 py-3 text-left font-medium">Monitor</th>
                  <th className="px-4 py-3 text-left font-medium">Verification</th>
                  <th className="px-4 py-3 text-left font-medium">Registrar</th>
                  <th className="px-4 py-3 text-left font-medium">Source</th>
                  <th className="px-4 py-3 text-left font-medium">Expires</th>
                  <th className="px-4 py-3 text-left font-medium">Days Left</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {domains.map((d) => (
                  <tr key={d.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-semibold">
                      {d.domainName}
                      {d.errorDetails && (
                        <p className="text-[11px] font-normal text-muted-foreground">{d.errorDetails}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <Link href={`/monitors/${d.monitor.id}`} className="text-emerald-500 hover:underline">
                        {d.monitor.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={d.verificationStatus} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{d.registrar || '—'}</td>
                    <td className="px-4 py-3 text-xs font-mono">{d.lookupSource || '—'}</td>
                    <td className="px-4 py-3 text-xs">
                      {d.expiresAt ? new Date(d.expiresAt).toLocaleDateString() : 'Unverifiable'}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {d.daysRemaining !== null ? `${d.daysRemaining}d` : '—'}
                    </td>
                  </tr>
                ))}
                {domains.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      <Globe className="mx-auto h-6 w-6 mb-2 opacity-40" />
                      No domain records inspected yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </SidebarShell>
  );
}
