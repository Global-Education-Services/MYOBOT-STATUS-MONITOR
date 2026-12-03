'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SidebarShell } from '@/components/SidebarShell';
import { Button, Card, StatusBadge } from '@/components/ui';
import { UptimeBars, UptimeBarItem } from '@/components/UptimeBars';

interface MonitorDetailResponse {
  monitor: {
    id: string;
    name: string;
    url: string;
    method: string;
    intervalSeconds: number;
    status: string;
    lastResponseTimeMs: number | null;
    lastStatusCode: number | null;
    lastError: string | null;
    sslCertificate?: {
      isValid: boolean;
      issuer: string | null;
      subject: string | null;
      expiresAt: string | null;
      daysRemaining: number | null;
    } | null;
    domain?: {
      domainName: string;
      registrar: string | null;
      expiresAt: string | null;
      daysRemaining: number | null;
      verificationStatus: string;
    } | null;
  };
  stats: {
    uptimePercentage: number;
    downtimePercentage: number;
    totalDowntimeSeconds: number;
    avgResponseTimeMs: number;
    minResponseTimeMs: number;
    maxResponseTimeMs: number;
    successfulChecks: number;
    failedChecks: number;
  };
  periodStats: Record<string, { uptimePercentage: number; avgResponseTimeMs: number }>;
  uptimeBars: UptimeBarItem[];
  checks: Array<{
    id: string;
    timestamp: string;
    statusCode: number | null;
    responseTimeMs: number | null;
    responseSize: number | null;
    result: string;
    errorDetails: string | null;
    location: string;
  }>;
  failedChecks: Array<{
    id: string;
    timestamp: string;
    result: string;
    errorDetails: string | null;
  }>;
}

export default function MonitorDetailPage() {
  const params = useParams<{ id: string }>();
  const [range, setRange] = useState('24h');
  const [data, setData] = useState<MonitorDetailResponse | null>(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/monitors/${params.id}?range=${range}`);
    if (res.ok) setData(await res.json());
  }, [params.id, range]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCheckNow = async () => {
    setChecking(true);
    try {
      await fetch(`/api/monitors/${params.id}/check-now`, { method: 'POST' });
      await load();
    } finally {
      setChecking(false);
    }
  };

  if (!data) {
    return (
      <SidebarShell>
        <p className="text-sm text-muted-foreground">Loading monitor details...</p>
      </SidebarShell>
    );
  }

  const { monitor, stats, periodStats } = data;
  const chartData = [...data.checks]
    .reverse()
    .map((c) => ({ time: c.timestamp, rt: c.responseTimeMs ?? 0 }));

  return (
    <SidebarShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <Link
              href="/monitors"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Monitors
            </Link>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold">{monitor.name}</h1>
              <StatusBadge status={monitor.status} />
            </div>
            <p className="text-xs text-muted-foreground">{monitor.url}</p>
          </div>

          <div className="flex items-center gap-2">
            {(['24h', '7d', '30d', '90d', '365d'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  range === r ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-card'
                }`}
              >
                {r}
              </button>
            ))}
            <Button onClick={handleCheckNow} disabled={checking}>
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              Check Now
            </Button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Uptime ({range})</p>
            <p className="text-xl font-bold text-emerald-500">{stats.uptimePercentage}%</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Downtime</p>
            <p className="text-xl font-bold">{stats.totalDowntimeSeconds}s</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Avg Latency</p>
            <p className="text-xl font-bold">{stats.avgResponseTimeMs} ms</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Min / Max</p>
            <p className="text-xl font-bold">
              {stats.minResponseTimeMs} / {stats.maxResponseTimeMs}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Successful</p>
            <p className="text-xl font-bold text-emerald-500">{stats.successfulChecks}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Failed</p>
            <p className="text-xl font-bold text-rose-500">{stats.failedChecks}</p>
          </Card>
        </div>

        {/* Multi-period uptime summary */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Uptime History Bars</h2>
            <div className="flex gap-4 text-xs">
              {Object.entries(periodStats).map(([k, v]) => (
                <span key={k} className="text-muted-foreground">
                  <strong className="text-foreground">{k}:</strong> {v.uptimePercentage}%
                </span>
              ))}
            </div>
          </div>
          <UptimeBars bars={data.uptimeBars} height="h-10" />
        </Card>

        {/* Response Time Chart */}
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-semibold">Response Time History (ms)</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis
                  dataKey="time"
                  tickFormatter={(v) => new Date(v).toLocaleTimeString()}
                  tick={{ fontSize: 10 }}
                />
                <YAxis tick={{ fontSize: 10 }} width={45} />
                <Tooltip labelFormatter={(v) => new Date(v).toLocaleString()} />
                <Area type="monotone" dataKey="rt" stroke="#10b981" fill="#10b981" fillOpacity={0.2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Failed Checks & Recent Checks */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold">Failed Checks</h2>
            {data.failedChecks.length === 0 ? (
              <p className="text-xs text-muted-foreground">No failed checks in this window.</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {data.failedChecks.map((fc) => (
                  <div key={fc.id} className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <StatusBadge status={fc.result} />
                      <span className="text-muted-foreground">
                        {new Date(fc.timestamp).toLocaleString()}
                      </span>
                    </div>
                    {fc.errorDetails && <p className="mt-1 text-rose-400">{fc.errorDetails}</p>}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold">SSL &amp; Domain Health</h2>
            <div className="space-y-3 text-xs">
              <div className="rounded-lg border p-3 space-y-1">
                <p className="font-semibold">SSL Certificate</p>
                {monitor.sslCertificate ? (
                  <>
                    <p>Status: {monitor.sslCertificate.isValid ? 'Valid' : 'Invalid'}</p>
                    <p>Issuer: {monitor.sslCertificate.issuer || '—'}</p>
                    <p>
                      Expires:{' '}
                      {monitor.sslCertificate.expiresAt
                        ? new Date(monitor.sslCertificate.expiresAt).toLocaleDateString()
                        : '—'}{' '}
                      ({monitor.sslCertificate.daysRemaining ?? '?'} days)
                    </p>
                  </>
                ) : (
                  <p className="text-muted-foreground">Not yet inspected</p>
                )}
              </div>

              <div className="rounded-lg border p-3 space-y-1">
                <p className="font-semibold">Domain Registration</p>
                {monitor.domain ? (
                  <>
                    <p>Domain: {monitor.domain.domainName}</p>
                    <p>Verification: {monitor.domain.verificationStatus}</p>
                    <p>Registrar: {monitor.domain.registrar || '—'}</p>
                    <p>
                      Expires:{' '}
                      {monitor.domain.expiresAt
                        ? `${new Date(monitor.domain.expiresAt).toLocaleDateString()} (${monitor.domain.daysRemaining}d)`
                        : 'Unverifiable'}
                    </p>
                  </>
                ) : (
                  <p className="text-muted-foreground">Not yet inspected</p>
                )}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </SidebarShell>
  );
}
