'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, MessageSquarePlus } from 'lucide-react';
import { SidebarShell } from '@/components/SidebarShell';
import { Button, Card, StatusBadge } from '@/components/ui';

interface IncidentItem {
  id: string;
  title: string;
  status: 'INVESTIGATING' | 'IDENTIFIED' | 'MONITORING' | 'RESOLVED';
  severity: string;
  startedAt: string;
  resolvedAt: string | null;
  durationSeconds: number | null;
  cause: string | null;
  monitor: { id: string; name: string; url: string };
  updates: Array<{
    id: string;
    status: string;
    message: string;
    createdAt: string;
    user?: { name: string } | null;
  }>;
}

export default function IncidentsPage() {
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [updateStatus, setUpdateStatus] = useState('IDENTIFIED');
  const [updateMessage, setUpdateMessage] = useState('');

  const load = async () => {
    const res = await fetch('/api/incidents');
    if (res.ok) {
      const data = await res.json();
      setIncidents(data.incidents || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const submitUpdate = async (incidentId: string) => {
    if (!updateMessage.trim()) return;
    await fetch(`/api/incidents/${incidentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: updateStatus, message: updateMessage }),
    });
    setActiveId(null);
    setUpdateMessage('');
    await load();
  };

  return (
    <SidebarShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Incidents</h1>
          <p className="text-sm text-muted-foreground">
            Automated outage detection, incident timelines, root-cause notes, and recovery tracking
          </p>
        </div>

        <div className="space-y-4">
          {incidents.map((inc) => (
            <Card key={inc.id} className="p-5 space-y-4">
              <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-base font-semibold">{inc.title}</h2>
                    <StatusBadge status={inc.status} />
                    <StatusBadge status={inc.severity} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {inc.monitor.name} ({inc.monitor.url}) • Started:{' '}
                    {new Date(inc.startedAt).toLocaleString()}
                    {inc.durationSeconds ? ` • Duration: ${inc.durationSeconds}s` : ''}
                  </p>
                  {inc.cause && <p className="text-xs text-rose-400 mt-1">Cause: {inc.cause}</p>}
                </div>

                {inc.status !== 'RESOLVED' && (
                  <Button
                    variant="outline"
                    onClick={() => setActiveId(activeId === inc.id ? null : inc.id)}
                  >
                    <MessageSquarePlus className="h-4 w-4" />
                    Post Update
                  </Button>
                )}
              </div>

              {activeId === inc.id && (
                <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
                  <div className="flex flex-wrap gap-3">
                    <select
                      value={updateStatus}
                      onChange={(e) => setUpdateStatus(e.target.value)}
                      className="rounded-lg border bg-background px-3 py-1.5 text-xs"
                    >
                      <option value="INVESTIGATING">Investigating</option>
                      <option value="IDENTIFIED">Identified</option>
                      <option value="MONITORING">Monitoring</option>
                      <option value="RESOLVED">Resolved</option>
                    </select>
                    <input
                      value={updateMessage}
                      onChange={(e) => setUpdateMessage(e.target.value)}
                      placeholder="Describe investigation progress or resolution..."
                      className="flex-1 rounded-lg border bg-background px-3 py-1.5 text-xs"
                    />
                    <Button onClick={() => submitUpdate(inc.id)}>Save Update</Button>
                  </div>
                </div>
              )}

              <div className="border-l-2 border-border pl-4 space-y-2.5">
                {inc.updates.map((u) => (
                  <div key={u.id} className="text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{u.status}</span>
                      <span className="text-muted-foreground">
                        {new Date(u.createdAt).toLocaleString()}
                      </span>
                      {u.user?.name && (
                        <span className="text-muted-foreground">by {u.user.name}</span>
                      )}
                    </div>
                    <p className="text-muted-foreground mt-0.5">{u.message}</p>
                  </div>
                ))}
              </div>
            </Card>
          ))}

          {incidents.length === 0 && (
            <Card className="p-10 text-center text-sm text-muted-foreground">
              <AlertTriangle className="mx-auto h-6 w-6 mb-2 opacity-40" />
              No incidents recorded. All monitored websites are healthy.
            </Card>
          )}
        </div>
      </div>
    </SidebarShell>
  );
}
