'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Pause, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { SidebarShell } from '@/components/SidebarShell';
import { Button, Card, StatusBadge } from '@/components/ui';

interface MonitorItem {
  id: string;
  name: string;
  url: string;
  method: string;
  intervalSeconds: number;
  status: string;
  lastResponseTimeMs: number | null;
  lastStatusCode: number | null;
  lastCheckAt: string | null;
  sslCertificate?: { isValid: boolean; daysRemaining: number | null } | null;
  domain?: { domainName: string; daysRemaining: number | null; verificationStatus: string } | null;
}

const INTERVAL_OPTIONS = [
  { value: 30, label: '30 seconds' },
  { value: 60, label: '1 minute' },
  { value: 300, label: '5 minutes' },
  { value: 600, label: '10 minutes' },
  { value: 900, label: '15 minutes' },
  { value: 1800, label: '30 minutes' },
];

export default function MonitorsPage() {
  const [monitors, setMonitors] = useState<MonitorItem[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    url: 'https://',
    method: 'GET',
    intervalSeconds: 60,
    timeoutMs: 10000,
    expectedStatusCode: 200,
    expectedKeyword: '',
    headersText: '',
    body: '',
    followRedirects: true,
    verifySsl: true,
    responseThresholdMs: 2000,
    failureThreshold: 3,
    recoveryThreshold: 2,
  });

  const loadMonitors = async () => {
    const res = await fetch('/api/monitors');
    if (res.ok) {
      const data = await res.json();
      setMonitors(data.monitors || []);
    }
  };

  useEffect(() => {
    loadMonitors();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      let headers: Record<string, string> | undefined;
      if (form.headersText.trim()) {
        headers = JSON.parse(form.headersText);
      }

      const res = await fetch('/api/monitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          url: form.url,
          method: form.method,
          intervalSeconds: Number(form.intervalSeconds),
          timeoutMs: Number(form.timeoutMs),
          expectedStatusCode: Number(form.expectedStatusCode),
          expectedKeyword: form.expectedKeyword || null,
          headers,
          body: form.body || null,
          followRedirects: form.followRedirects,
          verifySsl: form.verifySsl,
          responseThresholdMs: Number(form.responseThresholdMs),
          failureThreshold: Number(form.failureThreshold),
          recoveryThreshold: Number(form.recoveryThreshold),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create monitor');
      } else {
        setShowForm(false);
        setForm({ ...form, name: '', url: 'https://', expectedKeyword: '', headersText: '', body: '' });
        await loadMonitors();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid form input');
    } finally {
      setSubmitting(false);
    }
  };

  const togglePause = async (m: MonitorItem) => {
    const nextStatus = m.status === 'PAUSED' ? 'UP' : 'PAUSED';
    await fetch(`/api/monitors/${m.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadMonitors();
  };

  const runCheckNow = async (id: string) => {
    await fetch(`/api/monitors/${id}/check-now`, { method: 'POST' });
    await loadMonitors();
  };

  const deleteMonitor = async (id: string) => {
    await fetch(`/api/monitors/${id}`, { method: 'DELETE' });
    await loadMonitors();
  };

  return (
    <SidebarShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Website Monitors</h1>
            <p className="text-sm text-muted-foreground">
              Configure HTTP/HTTPS endpoints, intervals, keywords, and failure thresholds
            </p>
          </div>
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            Add Monitor
          </Button>
        </div>

        {showForm && (
          <Card className="p-6">
            <h2 className="text-base font-semibold mb-4">New Website Monitor</h2>
            {error && (
              <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-500">
                {error}
              </div>
            )}
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Website Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Production API"
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Website URL</label>
                <input
                  required
                  type="url"
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder="https://example.com/health"
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">HTTP Method</label>
                <select
                  value={form.method}
                  onChange={(e) => setForm({ ...form, method: e.target.value })}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                >
                  <option value="GET">GET</option>
                  <option value="HEAD">HEAD</option>
                  <option value="POST">POST</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">Interval</label>
                <select
                  value={form.intervalSeconds}
                  onChange={(e) => setForm({ ...form, intervalSeconds: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                >
                  {INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">Expected Status</label>
                <input
                  type="number"
                  value={form.expectedStatusCode}
                  onChange={(e) => setForm({ ...form, expectedStatusCode: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">Timeout (ms)</label>
                <input
                  type="number"
                  value={form.timeoutMs}
                  onChange={(e) => setForm({ ...form, timeoutMs: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Degraded Threshold (ms)
                </label>
                <input
                  type="number"
                  value={form.responseThresholdMs}
                  onChange={(e) => setForm({ ...form, responseThresholdMs: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Expected Keyword (Optional)
                </label>
                <input
                  value={form.expectedKeyword}
                  onChange={(e) => setForm({ ...form, expectedKeyword: e.target.value })}
                  placeholder="ok"
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Failure Threshold
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.failureThreshold}
                  onChange={(e) => setForm({ ...form, failureThreshold: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Recovery Threshold
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.recoveryThreshold}
                  onChange={(e) => setForm({ ...form, recoveryThreshold: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center gap-6 pt-5">
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={form.followRedirects}
                    onChange={(e) => setForm({ ...form, followRedirects: e.target.checked })}
                  />
                  Follow Redirects
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={form.verifySsl}
                    onChange={(e) => setForm({ ...form, verifySsl: e.target.checked })}
                  />
                  Verify SSL
                </label>
              </div>

              <div className="md:col-span-3 flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Creating...' : 'Create Monitor'}
                </Button>
              </div>
            </form>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Website</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-left font-medium">Method / Interval</th>
                  <th className="px-4 py-3 text-left font-medium">Latency</th>
                  <th className="px-4 py-3 text-left font-medium">SSL</th>
                  <th className="px-4 py-3 text-left font-medium">Domain</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {monitors.map((m) => (
                  <tr key={m.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link href={`/monitors/${m.id}`} className="font-semibold hover:text-emerald-500">
                        {m.name}
                      </Link>
                      <p className="text-xs text-muted-foreground truncate max-w-xs">{m.url}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={m.status} />
                    </td>
                    <td className="px-4 py-3 text-xs font-mono">
                      {m.method} • {m.intervalSeconds}s
                    </td>
                    <td className="px-4 py-3 text-xs font-mono">
                      {m.lastResponseTimeMs !== null ? `${m.lastResponseTimeMs}ms` : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {m.sslCertificate
                        ? m.sslCertificate.isValid
                          ? `${m.sslCertificate.daysRemaining ?? '?'}d`
                          : 'Invalid'
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {m.domain
                        ? m.domain.verificationStatus === 'VERIFIED'
                          ? `${m.domain.daysRemaining ?? '?'}d`
                          : m.domain.verificationStatus
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          onClick={() => runCheckNow(m.id)}
                          title="Run Check Now"
                          className="px-2 py-1"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => togglePause(m)}
                          title={m.status === 'PAUSED' ? 'Resume' : 'Pause'}
                          className="px-2 py-1"
                        >
                          {m.status === 'PAUSED' ? (
                            <Play className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Pause className="h-3.5 w-3.5 text-amber-500" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => deleteMonitor(m.id)}
                          title="Delete Monitor"
                          className="px-2 py-1 text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {monitors.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      No monitors configured yet.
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
