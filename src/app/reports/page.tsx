'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileBarChart } from 'lucide-react';
import { SidebarShell } from '@/components/SidebarShell';
import { Button, Card, StatusBadge } from '@/components/ui';

interface MonitorReportRow {
  id: string;
  name: string;
  url: string;
  status: string;
  uptimePercentage: number;
  downtimePercentage: number;
  totalDowntimeSeconds: number;
  avgResponseTimeMs: number;
  successfulChecks: number;
  failedChecks: number;
}

export default function ReportsPage() {
  const [range, setRange] = useState('30d');
  const [rows, setRows] = useState<MonitorReportRow[]>([]);
  const [recipients, setRecipients] = useState('');
  const [frequency, setFrequency] = useState('WEEKLY');
  const [scheduleMsg, setScheduleMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/reports?range=${range}`);
    if (res.ok) {
      const d = await res.json();
      setRows(d.monitorReports || []);
    }
  }, [range]);

  useEffect(() => {
    load();
  }, [load]);

  const scheduleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = recipients
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length === 0) return;

    const res = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `${frequency} Availability Report`,
        frequency,
        recipients: list,
        format: 'PDF',
      }),
    });
    if (res.ok) {
      setScheduleMsg('Scheduled email report created.');
      setRecipients('');
    }
  };

  return (
    <SidebarShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Reports &amp; Analytics</h1>
            <p className="text-sm text-muted-foreground">
              Generate daily, weekly, monthly, and annual uptime, SSL, and domain reports
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: '24h', label: 'Daily' },
              { id: '7d', label: 'Weekly' },
              { id: '30d', label: 'Monthly' },
              { id: '365d', label: 'Annual' },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setRange(p.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  range === p.id ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-card'
                }`}
              >
                {p.label}
              </button>
            ))}

            <a href={`/api/reports?range=${range}&format=csv`}>
              <Button variant="outline">
                <Download className="h-3.5 w-3.5" /> CSV
              </Button>
            </a>
            <a href={`/api/reports?range=${range}&format=pdf`}>
              <Button>
                <Download className="h-3.5 w-3.5" /> PDF
              </Button>
            </a>
          </div>
        </div>

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Website</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-left font-medium">Uptime</th>
                  <th className="px-4 py-3 text-left font-medium">Downtime</th>
                  <th className="px-4 py-3 text-left font-medium">Avg Response</th>
                  <th className="px-4 py-3 text-left font-medium">Checks (OK / Fail)</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{r.name}</p>
                      <p className="text-xs text-muted-foreground">{r.url}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 font-semibold text-emerald-500">
                      {r.uptimePercentage}%
                    </td>
                    <td className="px-4 py-3 text-xs">{r.totalDowntimeSeconds}s</td>
                    <td className="px-4 py-3 text-xs font-mono">{r.avgResponseTimeMs} ms</td>
                    <td className="px-4 py-3 text-xs font-mono">
                      {r.successfulChecks} / {r.failedChecks}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <FileBarChart className="h-4 w-4 text-emerald-500" />
            <h2 className="text-sm font-semibold">Scheduled Email Reports</h2>
          </div>
          {scheduleMsg && <p className="text-xs text-emerald-500">{scheduleMsg}</p>}
          <form onSubmit={scheduleReport} className="flex flex-wrap gap-3">
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              className="rounded-lg border bg-background px-3 py-2 text-sm"
            >
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
              <option value="ANNUAL">Annual</option>
            </select>
            <input
              required
              value={recipients}
              onChange={(e) => setRecipients(e.target.value)}
              placeholder="ops@example.com, sre@example.com"
              className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm"
            />
            <Button type="submit">Schedule Report</Button>
          </form>
        </Card>
      </div>
    </SidebarShell>
  );
}
