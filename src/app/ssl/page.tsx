'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { SidebarShell } from '@/components/SidebarShell';
import { Card, StatusBadge } from '@/components/ui';

interface SslItem {
  id: string;
  isValid: boolean;
  hostnameVerified: boolean;
  issuer: string | null;
  subject: string | null;
  expiresAt: string | null;
  daysRemaining: number | null;
  errorDetails: string | null;
  lastCheckedAt: string;
  monitor: { id: string; name: string; url: string; status: string };
}

export default function SslPage() {
  const [certs, setCerts] = useState<SslItem[]>([]);

  useEffect(() => {
    fetch('/api/ssl')
      .then((r) => (r.ok ? r.json() : { certificates: [] }))
      .then((d) => setCerts(d.certificates || []));
  }, []);

  return (
    <SidebarShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">SSL Certificates</h1>
          <p className="text-sm text-muted-foreground">
            Automated TLS certificate validity, hostname verification, and expiration warnings (30d / 15d / 7d / 3d / 1d)
          </p>
        </div>

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Website</th>
                  <th className="px-4 py-3 text-left font-medium">Health</th>
                  <th className="px-4 py-3 text-left font-medium">Hostname Match</th>
                  <th className="px-4 py-3 text-left font-medium">Issuer</th>
                  <th className="px-4 py-3 text-left font-medium">Expires</th>
                  <th className="px-4 py-3 text-left font-medium">Days Left</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {certs.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link href={`/monitors/${c.monitor.id}`} className="font-semibold hover:text-emerald-500">
                        {c.monitor.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">{c.monitor.url}</p>
                      {c.errorDetails && <p className="text-xs text-rose-500 mt-0.5">{c.errorDetails}</p>}
                    </td>
                    <td className="px-4 py-3">
                      {c.isValid ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-500">
                          <ShieldCheck className="h-4 w-4" /> Valid
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-500">
                          <ShieldAlert className="h-4 w-4" /> Invalid
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.hostnameVerified ? 'VERIFIED' : 'FAILED'} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground max-w-xs truncate">
                      {c.issuer || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {c.daysRemaining !== null ? (
                        <span
                          className={
                            c.daysRemaining <= 7
                              ? 'text-rose-500'
                              : c.daysRemaining <= 30
                                ? 'text-amber-500'
                                : 'text-emerald-500'
                          }
                        >
                          {c.daysRemaining}d
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
                {certs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      <Lock className="mx-auto h-6 w-6 mb-2 opacity-40" />
                      No HTTPS certificates inspected yet. Run a check on an HTTPS monitor to inspect its SSL chain.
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
