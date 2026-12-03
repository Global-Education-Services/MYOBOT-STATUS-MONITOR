'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Globe,
  Lock,
  RefreshCw,
  XCircle,
} from 'lucide-react';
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

interface OverviewResponse {
  summary: {
    totalMonitors: number;
    onlineCount: number;
    downCount: number;
    degradedCount: number;
    overallUptimePercentage: number;
    avgResponseTimeMs: number;
    activeIncidents: number;
    sslExpiringSoonCount: number;
    domainsExpiringSoonCount: number;
  };
  uptimeBars: UptimeBarItem[];
  responseTrend: Array<{
    time: string;
    avgResponseTimeMs: number;
    uptimePercentage: number;
  }>;
  monitors: Array<{
    id: string;
    name: string;
    url: string;
    status: string;
    lastResponseTimeMs: number | null;
    lastStatusCode: number | null;
    lastCheckAt: string | null;
  }>;
  recentIncidents: Array<{
    id: string;
    title: string;
    status: string;
    severity: string;
    startedAt: string;
    monitor: { id: string; name: string };
  }>;
  recentChecks: Array<{
    id: string;
    timestamp: string;
    statusCode: number | null;
    responseTimeMs: number | null;
    result: string;
    location: string;
    monitor: { id: string; name: string };
  }>;
  expiringSsl: Array<{
    id: string;
    daysRemaining: number | null;
    isValid: boolean;
    monitor: { id: string; name: string; url: string };
  }>;
  expiringDomains: Array<{
    id: string;
    domainName: string;
    daysRemaining: number | null;
    monitor: { id: string; name: string };
  }>;
}

const DATE_RANGES = [
  { id: '24h', label: 'Last 24 hours' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: 'custom', label: 'Custom' },
];

export default function OverviewPage() {
  const [range, setRange] = useState('24h');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ range });
      if (range === 'custom' && customFrom) params.set('from', customFrom);
      if (range === 'custom' && customTo) params.set('to', customTo);
      const res = await fetch(`/api/overview?${params.toString()}`);
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [range, customFrom, customTo]);

  useEffect(() => {
    fetchOverview();
    const timer = setInterval(fetchOverview, 30000);
    return () => clearInterval(timer);
  }, [fetchOverview]);

  const s = data?.summary;

  return (
    <SidebarShell>
      <div className="space-y-6">
        {/* Header & Date Filter */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Monitoring Overview</h1>
            <p className="text-sm text-muted-foreground">
              Real-time website availability, response latency, SSL &amp; domain health
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border bg-card p-1">
              {DATE_RANGES.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setRange(r.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    range === r.id
                      ? 'bg-emerald-500 text-white'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            {range === 'custom' && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="rounded-lg border bg-card px-2.5 py-1 text-xs"
                />
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="rounded-lg border bg-card px-2.5 py-1 text-xs"
                />
              </div>
            )}

            <Button variant="outline" onClick={fetchOverview} className="px-2.5 py-1.5 text-xs">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* 9 KPI Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Total Monitored</span>
              <Activity className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">{s?.totalMonitors ?? 0}</p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Websites Online</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-500">{s?.onlineCount ?? 0}</p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Websites Down</span>
              <XCircle className="h-4 w-4 text-rose-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-rose-500">{s?.downCount ?? 0}</p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Degraded</span>
              <AlertTriangle className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-500">{s?.degradedCount ?? 0}</p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Overall Uptime</span>
              <Activity className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">{s?.overallUptimePercentage ?? 100}%</p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Avg Response</span>
              <Clock className="h-4 w-4 text-sky-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">{s?.avgResponseTimeMs ?? 0} ms</p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Active Incidents</span>
              <AlertTriangle className="h-4 w-4 text-rose-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">{s?.activeIncidents ?? 0}</p>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>SSL Expiring Soon</span>
              <Lock className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">{s?.sslExpiringSoonCount ?? 0}</p>
          </Card>

          <Card className="p-4 col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Domains Expiring</span>
              <Globe className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">{s?.domainsExpiringSoonCount ?? 0}</p>
          </Card>
        </div>

        {/* Availability Bar & Response Time Chart */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">Overall Website Availability</h2>
                <p className="text-xs text-muted-foreground">
                  Segmented uptime history across all active monitors
                </p>
              </div>
              <span className="text-sm font-bold text-emerald-500">
                {s?.overallUptimePercentage ?? 100}%
              </span>
            </div>
            {data?.uptimeBars && <UptimeBars bars={data.uptimeBars} height="h-10" />}
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Start of period</span>
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Operational
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-500" /> Degraded
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-500" /> Down
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-indigo-500" /> Maintenance
                </span>
              </div>
              <span>Now</span>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">Response Time Trends (ms)</h2>
                <p className="text-xs text-muted-foreground">Average latency across checks</p>
              </div>
              <span className="text-xs font-medium text-muted-foreground">
                Avg: {s?.avgResponseTimeMs ?? 0}ms
              </span>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.responseTrend || []}>
                  <defs>
                    <linearGradient id="rtGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis
                    dataKey="time"
                    tickFormatter={(v) => new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    tick={{ fontSize: 10 }}
                  />
                  <YAxis tick={{ fontSize: 10 }} width={40} />
                  <Tooltip
                    labelFormatter={(v) => new Date(v).toLocaleString()}
                    formatter={(val: number) => [`${val} ms`, 'Response Time']}
                  />
                  <Area
                    type="monotone"
                    dataKey="avgResponseTimeMs"
                    stroke="#10b981"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#rtGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        {/* Website Status List & Recent Incidents */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Website Status List</h2>
              <Link href="/monitors" className="text-xs font-medium text-emerald-500 hover:underline">
                Manage monitors →
              </Link>
            </div>

            {!data?.monitors?.length ? (
              <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                No websites monitored yet.{' '}
                <Link href="/monitors" className="text-emerald-500 underline">
                  Add your first website
                </Link>
              </div>
            ) : (
              <div className="divide-y">
                {data.monitors.map((m) => (
                  <Link
                    key={m.id}
                    href={`/monitors/${m.id}`}
                    className="flex items-center justify-between py-3 hover:bg-muted/40 px-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm truncate">{m.name}</span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{m.url}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono text-muted-foreground">
                        {m.lastResponseTimeMs !== null ? `${m.lastResponseTimeMs}ms` : '—'}
                      </span>
                      <StatusBadge status={m.status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent Incidents</h2>
              <Link href="/incidents" className="text-xs font-medium text-emerald-500 hover:underline">
                View all →
              </Link>
            </div>
            {!data?.recentIncidents?.length ? (
              <p className="text-xs text-muted-foreground py-6 text-center">
                No incidents recorded in this period.
              </p>
            ) : (
              <div className="space-y-3">
                {data.recentIncidents.map((inc) => (
                  <div key={inc.id} className="rounded-lg border p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{inc.title}</span>
                      <StatusBadge status={inc.status} />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {inc.monitor.name} • {new Date(inc.startedAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Recent Checks & Upcoming Expirations */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-semibold">Recent Monitoring Activity</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-2 font-medium">Website</th>
                    <th className="pb-2 font-medium">Result</th>
                    <th className="pb-2 font-medium">Code</th>
                    <th className="pb-2 font-medium">Latency</th>
                    <th className="pb-2 font-medium">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(data?.recentChecks || []).slice(0, 10).map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 font-medium">{c.monitor.name}</td>
                      <td className="py-2">
                        <StatusBadge status={c.result} />
                      </td>
                      <td className="py-2 font-mono">{c.statusCode ?? '—'}</td>
                      <td className="py-2 font-mono">
                        {c.responseTimeMs !== null ? `${c.responseTimeMs}ms` : '—'}
                      </td>
                      <td className="py-2 text-muted-foreground">
                        {new Date(c.timestamp).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-semibold">Upcoming SSL &amp; Domain Expirations</h2>
            <div className="space-y-3">
              {(data?.expiringSsl || []).map((ssl) => (
                <div key={ssl.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div className="flex items-center gap-2.5">
                    <Lock className="h-4 w-4 text-amber-500" />
                    <div>
                      <p className="text-xs font-semibold">{ssl.monitor.name} (SSL)</p>
                      <p className="text-[11px] text-muted-foreground">{ssl.monitor.url}</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-amber-500">
                    {ssl.isValid ? `${ssl.daysRemaining ?? '?'}d left` : 'Invalid'}
                  </span>
                </div>
              ))}
              {(data?.expiringDomains || []).map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div className="flex items-center gap-2.5">
                    <Globe className="h-4 w-4 text-amber-500" />
                    <div>
                      <p className="text-xs font-semibold">{d.domainName} (Domain)</p>
                      <p className="text-[11px] text-muted-foreground">{d.monitor.name}</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-amber-500">
                    {d.daysRemaining ?? '?'}d left
                  </span>
                </div>
              ))}
              {!data?.expiringSsl?.length && !data?.expiringDomains?.length && (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No SSL certificates or domains expiring within 30 days.
                </p>
              )}
            </div>
          </Card>
        </div>
      </div>
    </SidebarShell>
  );
}
