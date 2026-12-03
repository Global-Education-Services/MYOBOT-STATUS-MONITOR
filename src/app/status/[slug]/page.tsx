'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, AlertTriangle, XCircle, CalendarClock } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { Card, StatusBadge } from '@/components/ui';
import { UptimeBars, UptimeBarItem } from '@/components/UptimeBars';

interface PublicStatusPayload {
  statusPage: {
    name: string;
    description: string | null;
    brandColor: string;
    showUptime: boolean;
    showIncidents: boolean;
    services: Array<{
      id: string;
      groupName: string;
      displayName: string | null;
      monitor: {
        id: string;
        name: string;
        status: string;
        lastResponseTimeMs: number | null;
      };
      stats: { uptimePercentage: number };
      uptimeBars: UptimeBarItem[];
    }>;
  };
  incidents: Array<{
    id: string;
    title: string;
    status: string;
    startedAt: string;
    monitor: { name: string };
    updates: Array<{ id: string; status: string; message: string; createdAt: string }>;
  }>;
  maintenances: Array<{
    id: string;
    title: string;
    description: string | null;
    startTime: string;
    endTime: string;
  }>;
}

export default function PublicStatusPage() {
  const params = useParams<{ slug: string }>();
  const [data, setData] = useState<PublicStatusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/status-pages/${params.slug}`)
      .then(async (r) => {
        if (!r.ok) {
          const d = await r.json();
          throw new Error(d.error || 'Status page unavailable');
        }
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [params.slug]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="max-w-md p-8 text-center space-y-3">
          <BrandLogo />
          <p className="text-sm text-rose-500">{error}</p>
        </Card>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-sm text-muted-foreground">Loading status page...</p>
      </div>
    );
  }

  const { statusPage, incidents, maintenances } = data;
  const anyDown = statusPage.services.some((s) => s.monitor.status === 'DOWN');
  const anyDegraded = statusPage.services.some((s) => s.monitor.status === 'DEGRADED');

  return (
    <div className="min-h-screen bg-background py-10 px-4">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{statusPage.name}</h1>
            {statusPage.description && (
              <p className="text-sm text-muted-foreground mt-1">{statusPage.description}</p>
            )}
          </div>
          <BrandLogo />
        </header>

        {/* Global Banner */}
        <Card
          className={`p-5 flex items-center gap-3 border ${
            anyDown
              ? 'border-rose-500/40 bg-rose-500/10'
              : anyDegraded
                ? 'border-amber-500/40 bg-amber-500/10'
                : 'border-emerald-500/40 bg-emerald-500/10'
          }`}
        >
          {anyDown ? (
            <XCircle className="h-6 w-6 text-rose-500" />
          ) : anyDegraded ? (
            <AlertTriangle className="h-6 w-6 text-amber-500" />
          ) : (
            <CheckCircle2 className="h-6 w-6 text-emerald-500" />
          )}
          <div>
            <p className="font-semibold">
              {anyDown
                ? 'Service Disruption Detected'
                : anyDegraded
                  ? 'Degraded Performance Observed'
                  : 'All Systems Operational'}
            </p>
            <p className="text-xs text-muted-foreground">
              Last updated {new Date().toLocaleTimeString()}
            </p>
          </div>
        </Card>

        {/* Services */}
        <Card className="divide-y">
          {statusPage.services.map((svc) => (
            <div key={svc.id} className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold text-sm">
                    {svc.displayName || svc.monitor.name}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{svc.groupName}</p>
                </div>
                <div className="flex items-center gap-3">
                  {statusPage.showUptime && (
                    <span className="text-xs font-semibold text-emerald-500">
                      {svc.stats.uptimePercentage}% uptime
                    </span>
                  )}
                  <StatusBadge status={svc.monitor.status} />
                </div>
              </div>
              {statusPage.showUptime && <UptimeBars bars={svc.uptimeBars} height="h-7" />}
            </div>
          ))}
        </Card>

        {/* Scheduled Maintenance */}
        {maintenances.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Scheduled Maintenance</h2>
            {maintenances.map((m) => (
              <Card key={m.id} className="p-4 flex items-start gap-3">
                <CalendarClock className="h-4 w-4 text-indigo-400 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold">{m.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(m.startTime).toLocaleString()} → {new Date(m.endTime).toLocaleString()}
                  </p>
                  {m.description && <p className="text-xs mt-1">{m.description}</p>}
                </div>
              </Card>
            ))}
          </div>
        )}

        {/* Incident History */}
        {statusPage.showIncidents && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Recent Incidents</h2>
            {incidents.length === 0 ? (
              <Card className="p-6 text-center text-xs text-muted-foreground">
                No incidents reported in the last 30 days.
              </Card>
            ) : (
              incidents.map((inc) => (
                <Card key={inc.id} className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{inc.title}</span>
                    <StatusBadge status={inc.status} />
                  </div>
                  <div className="space-y-1.5 border-l-2 pl-3">
                    {inc.updates.map((u) => (
                      <div key={u.id} className="text-xs">
                        <span className="font-medium">{u.status}</span> —{' '}
                        <span className="text-muted-foreground">{u.message}</span>
                      </div>
                    ))}
                  </div>
                </Card>
              ))
            )}
          </div>
        )}

        <footer className="text-center text-xs text-muted-foreground pt-4">
          Powered by MYOBOT STATUS MONITOR
        </footer>
      </div>
    </div>
  );
}
