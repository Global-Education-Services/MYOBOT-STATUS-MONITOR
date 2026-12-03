'use client';

import React, { useEffect, useState } from 'react';
import { Bell, Plus, Send, Trash2 } from 'lucide-react';
import { SidebarShell } from '@/components/SidebarShell';
import { Button, Card, StatusBadge } from '@/components/ui';

interface ChannelItem {
  id: string;
  name: string;
  type: 'SMTP' | 'TELEGRAM' | 'WEBHOOK' | 'BROWSER';
  isEnabled: boolean;
  publicSummary: Record<string, unknown> | null;
}

interface GroupItem {
  id: string;
  name: string;
  events: string[];
  channels: Array<{ channel: { id: string; name: string; type: string } }>;
}

interface LogItem {
  id: string;
  event: string;
  recipient: string;
  subject: string;
  status: string;
  errorMessage: string | null;
  createdAt: string;
}

const ALL_EVENTS = [
  'MONITOR_DOWN',
  'MONITOR_RECOVERED',
  'MONITOR_DEGRADED',
  'SSL_EXPIRING',
  'SSL_FAILED',
  'DOMAIN_EXPIRING',
  'INCIDENT_CREATED',
  'INCIDENT_RESOLVED',
];

export default function NotificationsPage() {
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [showChannelForm, setShowChannelForm] = useState(false);
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const [cName, setCName] = useState('');
  const [cType, setCType] = useState<'SMTP' | 'TELEGRAM' | 'WEBHOOK' | 'BROWSER'>('SMTP');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpTo, setSmtpTo] = useState('');
  const [tgToken, setTgToken] = useState('');
  const [tgChatId, setTgChatId] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whSecret, setWhSecret] = useState('');

  const [gName, setGName] = useState('');
  const [gChannels, setGChannels] = useState<string[]>([]);
  const [gEvents, setGEvents] = useState<string[]>(['MONITOR_DOWN', 'MONITOR_RECOVERED']);

  const load = async () => {
    const [cRes, gRes, lRes] = await Promise.all([
      fetch('/api/notifications/channels'),
      fetch('/api/notifications/groups'),
      fetch('/api/notifications/logs'),
    ]);
    if (cRes.ok) setChannels((await cRes.json()).channels || []);
    if (gRes.ok) setGroups((await gRes.json()).groups || []);
    if (lRes.ok) setLogs((await lRes.json()).logs || []);
  };

  useEffect(() => {
    load();
  }, []);

  const createChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    let config: Record<string, unknown> = {};
    if (cType === 'SMTP') {
      config = {
        host: smtpHost,
        port: Number(smtpPort),
        user: smtpUser,
        pass: smtpPass,
        recipients: smtpTo.split(',').map((s) => s.trim()),
      };
    } else if (cType === 'TELEGRAM') {
      config = { botToken: tgToken, chatId: tgChatId };
    } else if (cType === 'WEBHOOK') {
      config = { url: whUrl, secret: whSecret };
    }

    await fetch('/api/notifications/channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cName, type: cType, config }),
    });
    setShowChannelForm(false);
    setCName('');
    await load();
  };

  const createGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (gChannels.length === 0 || gEvents.length === 0) return;
    await fetch('/api/notifications/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: gName, channelIds: gChannels, events: gEvents }),
    });
    setShowGroupForm(false);
    setGName('');
    await load();
  };

  const sendTest = async (channelId: string) => {
    setTestResult(null);
    const res = await fetch('/api/notifications/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelId }),
    });
    const d = await res.json();
    setTestResult(res.ok ? 'Test notification dispatched!' : `Failed: ${d.error}`);
    await load();
  };

  return (
    <SidebarShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
            <p className="text-sm text-muted-foreground">
              Configure encrypted SMTP, Telegram, Webhook &amp; Browser alert channels and groups
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setShowGroupForm((v) => !v)}>
              <Plus className="h-4 w-4" /> Alert Group
            </Button>
            <Button onClick={() => setShowChannelForm((v) => !v)}>
              <Plus className="h-4 w-4" /> Add Channel
            </Button>
          </div>
        </div>

        {testResult && (
          <Card className="p-3 text-xs font-medium border-emerald-500/30 bg-emerald-500/10">
            {testResult}
          </Card>
        )}

        {showChannelForm && (
          <Card className="p-6">
            <form onSubmit={createChannel} className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Channel Name</label>
                <input
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Ops On-Call Telegram"
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Type</label>
                <select
                  value={cType}
                  onChange={(e) => setCType(e.target.value as typeof cType)}
                  className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
                >
                  <option value="SMTP">SMTP Email</option>
                  <option value="TELEGRAM">Telegram Bot</option>
                  <option value="WEBHOOK">Webhook</option>
                  <option value="BROWSER">Browser Notifications</option>
                </select>
              </div>

              {cType === 'SMTP' && (
                <>
                  <input
                    required
                    placeholder="SMTP Host (e.g. smtp.mailgun.org)"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    className="rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                  <input
                    required
                    type="number"
                    placeholder="Port (587)"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(Number(e.target.value))}
                    className="rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                  <input
                    placeholder="SMTP Username"
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    className="rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    placeholder="SMTP Password"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    className="rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                  <input
                    required
                    placeholder="Recipients (comma-separated emails)"
                    value={smtpTo}
                    onChange={(e) => setSmtpTo(e.target.value)}
                    className="md:col-span-2 rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                </>
              )}

              {cType === 'TELEGRAM' && (
                <>
                  <input
                    required
                    type="password"
                    placeholder="Telegram Bot Token"
                    value={tgToken}
                    onChange={(e) => setTgToken(e.target.value)}
                    className="rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                  <input
                    required
                    placeholder="Telegram Chat ID"
                    value={tgChatId}
                    onChange={(e) => setTgChatId(e.target.value)}
                    className="rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                </>
              )}

              {cType === 'WEBHOOK' && (
                <>
                  <input
                    required
                    type="url"
                    placeholder="https://hooks.example.com/myobot"
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                    className="rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    placeholder="Signing Secret (Optional)"
                    value={whSecret}
                    onChange={(e) => setWhSecret(e.target.value)}
                    className="rounded-lg border bg-background px-3 py-2 text-sm"
                  />
                </>
              )}

              <div className="md:col-span-2 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowChannelForm(false)}>
                  Cancel
                </Button>
                <Button type="submit">Save Channel</Button>
              </div>
            </form>
          </Card>
        )}

        {showGroupForm && (
          <Card className="p-6">
            <form onSubmit={createGroup} className="space-y-4">
              <input
                required
                placeholder="Alert Group Name (e.g. Critical Production Alerts)"
                value={gName}
                onChange={(e) => setGName(e.target.value)}
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
              />
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Channels</p>
                <div className="flex flex-wrap gap-2">
                  {channels.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() =>
                        setGChannels((prev) =>
                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                        )
                      }
                      className={`rounded-lg border px-3 py-1 text-xs ${
                        gChannels.includes(c.id) ? 'bg-emerald-500 text-white' : 'bg-card'
                      }`}
                    >
                      {c.name} ({c.type})
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">Events</p>
                <div className="flex flex-wrap gap-2">
                  {ALL_EVENTS.map((ev) => (
                    <button
                      type="button"
                      key={ev}
                      onClick={() =>
                        setGEvents((prev) =>
                          prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] ${
                        gEvents.includes(ev) ? 'bg-emerald-500 text-white' : 'bg-card'
                      }`}
                    >
                      {ev}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowGroupForm(false)}>
                  Cancel
                </Button>
                <Button type="submit">Save Alert Group</Button>
              </div>
            </form>
          </Card>
        )}

        {/* Channels & Groups */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold">Configured Channels</h2>
            {channels.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="text-sm font-semibold">{c.name}</p>
                  <p className="text-xs text-muted-foreground">{c.type}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={() => sendTest(c.id)} className="text-xs py-1 px-2.5">
                    <Send className="h-3 w-3" /> Test
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={async () => {
                      await fetch(`/api/notifications/channels?id=${c.id}`, { method: 'DELETE' });
                      load();
                    }}
                    className="text-rose-500 px-2"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
            {channels.length === 0 && (
              <p className="text-xs text-muted-foreground">No notification channels configured.</p>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold">Alert Groups</h2>
            {groups.map((g) => (
              <div key={g.id} className="rounded-lg border p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{g.name}</span>
                  <Button
                    variant="ghost"
                    onClick={async () => {
                      await fetch(`/api/notifications/groups?id=${g.id}`, { method: 'DELETE' });
                      load();
                    }}
                    className="text-rose-500 px-2"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Channels: {g.channels.map((c) => c.channel.name).join(', ')}
                </p>
                <p className="text-[11px] text-muted-foreground">Events: {g.events.join(', ')}</p>
              </div>
            ))}
            {groups.length === 0 && (
              <p className="text-xs text-muted-foreground">No alert groups configured.</p>
            )}
          </Card>
        </div>

        {/* Notification Delivery Logs */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-emerald-500" />
            <h2 className="text-sm font-semibold">Notification History</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th className="py-2 text-left">Event</th>
                  <th className="py-2 text-left">Recipient</th>
                  <th className="py-2 text-left">Subject</th>
                  <th className="py-2 text-left">Status</th>
                  <th className="py-2 text-left">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 font-mono">{l.event}</td>
                    <td className="py-2">{l.recipient}</td>
                    <td className="py-2 max-w-xs truncate">{l.subject}</td>
                    <td className="py-2">
                      <StatusBadge status={l.status} />
                    </td>
                    <td className="py-2 text-muted-foreground">
                      {new Date(l.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </SidebarShell>
  );
}
