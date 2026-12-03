'use client';

import React, { useEffect, useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { SidebarShell } from '@/components/SidebarShell';
import { Button, Card, StatusBadge } from '@/components/ui';

interface MaintenanceItem {
  id: string;
  title: string;
  description: string | null;
  startTime: string;
  endTime: string;
  isRecurring: boolean;
  recurrenceRule: string | null;
  suppressAlerts: boolean;
  monitors: Array<{ monitor: { id: string; name: string } }>;
}

interface MonitorOption {
  id: string;
  name: string;
}

export default function MaintenancePage() {
  const [windows, setWindows] = useState<MaintenanceItem[]>([]);
  const [monitors, setMonitors] = useState<MonitorOption[]>([]);
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceRule, setRecurrenceRule] = useState('WEEKLY');
  const [suppressAlerts, setSuppressAlerts] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const load = async () => {
    const [wRes, mRes] = await Promise.all([fetch('/api/maintenance'), fetch('/api/monitors')]);
    if (wRes.ok) {
      const d = await wRes.json();
      setWindows(d.windows || []);
    }
    if (mRes.ok) {
      const d = await mRes.json();
      setMonitors(d.monitors || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    await fetch('/api/maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        description,
        startTime: new Date(startTime).toISOString(),
        endTime: new Date(endTime).toISOString(),
        isRecurring,
        recurrenceRule: isRecurring ? recurrenceRule : null,
        suppressAlerts,
        monitorIds: selectedIds,
      }),
    });
    setShowForm(false);
    setTitle('');
    setDescription('');
    setSelectedIds([]);
    await load();
  };

  const removeWindow = async (id: string) => {
    await fetch(`/api/maintenance/${id}`, { method: 'DELETE' });
    await load();
  };

  const toggleMonitor = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <SidebarShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Maintenance Windows</h1>
            <p className="text-sm text-muted-foreground">
              Schedule planned maintenance, automatically switch monitor status, and suppress outage alerts
            </p>
          </div>
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" /> Schedule Maintenance
          </Button>
        </div>

        {showForm && (
          <Card className="p-6">
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Database Upgrade Window"
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Description</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Scheduled TLS & server maintenance"
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Start Time</label>
                <input
                  required
                  type="datetime-local"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">End Time</label>
                <input
                  required
                  type="datetime-local"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="md:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Select Websites</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {monitors.map((m) => (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => toggleMonitor(m.id)}
                      className={`rounded-lg border px-3 py-1 text-xs ${
                        selectedIds.includes(m.id)
                          ? 'bg-emerald-500 text-white border-emerald-500'
                          : 'bg-card'
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={suppressAlerts}
                    onChange={(e) => setSuppressAlerts(e.target.checked)}
                  />
                  Suppress Outage Alerts
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                  />
                  Recurring
                </label>
                {isRecurring && (
                  <select
                    value={recurrenceRule}
                    onChange={(e) => setRecurrenceRule(e.target.value)}
                    className="rounded-lg border bg-background px-2 py-1 text-xs"
                  >
                    <option value="DAILY">Daily</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                  </select>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                  Cancel
                </Button>
                <Button type="submit">Save Window</Button>
              </div>
            </form>
          </Card>
        )}

        <div className="space-y-3">
          {windows.map((w) => (
            <Card key={w.id} className="p-5 flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-indigo-400" />
                  <h3 className="font-semibold text-sm">{w.title}</h3>
                  <StatusBadge status="MAINTENANCE" />
                  {w.isRecurring && (
                    <span className="text-[11px] rounded bg-muted px-2 py-0.5">
                      {w.recurrenceRule}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {new Date(w.startTime).toLocaleString()} → {new Date(w.endTime).toLocaleString()}
                </p>
                <p className="text-xs text-muted-foreground">
                  Websites: {w.monitors.map((m) => m.monitor.name).join(', ')}
                </p>
              </div>
              <Button variant="ghost" onClick={() => removeWindow(w.id)} className="text-rose-500">
                <Trash2 className="h-4 w-4" />
              </Button>
            </Card>
          ))}
          {windows.length === 0 && (
            <Card className="p-10 text-center text-sm text-muted-foreground">
              No maintenance windows scheduled.
            </Card>
          )}
        </div>
      </div>
    </SidebarShell>
  );
}
