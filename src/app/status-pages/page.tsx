'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Plus, Radio, Trash2 } from 'lucide-react';
import { SidebarShell } from '@/components/SidebarShell';
import { Button, Card, StatusBadge } from '@/components/ui';

interface StatusPageItem {
  id: string;
  name: string;
  slug: string;
  customDomain: string | null;
  isPublic: boolean;
  brandColor: string;
  services: Array<{ id: string; groupName: string; monitor: { id: string; name: string; status: string } }>;
}

interface MonitorOpt {
  id: string;
  name: string;
}

export default function StatusPagesAdmin() {
  const [pages, setPages] = useState<StatusPageItem[]>([]);
  const [monitors, setMonitors] = useState<MonitorOpt[]>([]);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [description, setDescription] = useState('');
  const [brandColor, setBrandColor] = useState('#10b981');
  const [isPublic, setIsPublic] = useState(true);
  const [selectedMonitors, setSelectedMonitors] = useState<string[]>([]);

  const load = async () => {
    const [pRes, mRes] = await Promise.all([fetch('/api/status-pages'), fetch('/api/monitors')]);
    if (pRes.ok) {
      const d = await pRes.json();
      setPages(d.statusPages || []);
    }
    if (mRes.ok) {
      const d = await mRes.json();
      setMonitors(d.monitors || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createPage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedMonitors.length === 0) return;
    await fetch('/api/status-pages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        slug,
        customDomain: customDomain || null,
        description: description || null,
        brandColor,
        isPublic,
        services: selectedMonitors.map((id) => ({ monitorId: id, groupName: 'Core Services' })),
      }),
    });
    setShowForm(false);
    setName('');
    setSlug('');
    setSelectedMonitors([]);
    await load();
  };

  const deletePage = async (id: string) => {
    await fetch(`/api/status-pages?id=${id}`, { method: 'DELETE' });
    await load();
  };

  return (
    <SidebarShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Status Pages</h1>
            <p className="text-sm text-muted-foreground">
              Create branded public or private status pages with uptime bars and incident timelines
            </p>
          </div>
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" /> Create Status Page
          </Button>
        </div>

        {showForm && (
          <Card className="p-6">
            <form onSubmit={createPage} className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Page Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="MYOBOT Cloud Status"
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">URL Slug</label>
                <input
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                  placeholder="myobot-cloud"
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Custom Domain (Optional)
                </label>
                <input
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder="status.example.com"
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Brand Accent</label>
                <input
                  type="color"
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  className="mt-1 h-9 w-24 rounded-lg border bg-background p-1"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Description</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Real-time status for all public services"
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Included Websites</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {monitors.map((m) => (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() =>
                        setSelectedMonitors((prev) =>
                          prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id]
                        )
                      }
                      className={`rounded-lg border px-3 py-1 text-xs ${
                        selectedMonitors.includes(m.id)
                          ? 'bg-emerald-500 text-white border-emerald-500'
                          : 'bg-card'
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                />
                Publicly Accessible
              </label>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                  Cancel
                </Button>
                <Button type="submit">Create Page</Button>
              </div>
            </form>
          </Card>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {pages.map((p) => (
            <Card key={p.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-emerald-500" />
                    <h3 className="font-semibold">{p.name}</h3>
                    <StatusBadge status={p.isPublic ? 'PUBLIC' : 'PRIVATE'} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    /status/{p.slug} {p.customDomain ? `• ${p.customDomain}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Link
                    href={`/status/${p.slug}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs hover:bg-accent"
                  >
                    View <ExternalLink className="h-3 w-3" />
                  </Link>
                  <Button variant="ghost" onClick={() => deletePage(p.id)} className="text-rose-500 px-2">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Services: {p.services.map((s) => s.monitor.name).join(', ')}
              </p>
            </Card>
          ))}
        </div>
      </div>
    </SidebarShell>
  );
}
