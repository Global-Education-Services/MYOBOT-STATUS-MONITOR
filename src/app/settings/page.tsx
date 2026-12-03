'use client';

import React, { useEffect, useState } from 'react';
import { Shield, Users } from 'lucide-react';
import { SidebarShell } from '@/components/SidebarShell';
import { Button, Card, StatusBadge } from '@/components/ui';

interface UserRow {
  id: string;
  email: string;
  name: string;
  isActive: boolean;
  role: { type: string; name: string };
}

interface AuditRow {
  id: string;
  action: string;
  resource: string;
  resourceId: string | null;
  createdAt: string;
  user?: { email: string; name: string } | null;
}

export default function SettingsPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'MANAGER' | 'READ_ONLY'>('MANAGER');
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const [uRes, aRes] = await Promise.all([fetch('/api/users'), fetch('/api/audit-logs')]);
    if (uRes.ok) setUsers((await uRes.json()).users || []);
    if (aRes.ok) setAuditLogs((await aRes.json()).logs || []);
  };

  useEffect(() => {
    load();
  }, []);

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, name, password, role }),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg(d.error || 'Failed to create user');
    } else {
      setEmail('');
      setName('');
      setPassword('');
      setMsg('User created successfully.');
      await load();
    }
  };

  return (
    <SidebarShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings &amp; Administration</h1>
          <p className="text-sm text-muted-foreground">
            Role-based access control, user management, security policies, and audit logs
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-500" />
              <h2 className="text-sm font-semibold">User Management</h2>
            </div>
            {msg && <p className="text-xs text-emerald-500">{msg}</p>}
            <form onSubmit={createUser} className="grid gap-3 md:grid-cols-2">
              <input
                required
                placeholder="Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-lg border bg-background px-3 py-2 text-xs"
              />
              <input
                required
                type="email"
                placeholder="Email Address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-lg border bg-background px-3 py-2 text-xs"
              />
              <input
                required
                type="password"
                placeholder="Password (min 8 chars)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-lg border bg-background px-3 py-2 text-xs"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as typeof role)}
                className="rounded-lg border bg-background px-3 py-2 text-xs"
              >
                <option value="ADMIN">Administrator</option>
                <option value="MANAGER">Monitoring Manager</option>
                <option value="READ_ONLY">Read-Only</option>
              </select>
              <Button type="submit" className="md:col-span-2">
                Create User
              </Button>
            </form>

            <div className="divide-y pt-2">
              {users.map((u) => (
                <div key={u.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold">{u.name}</p>
                    <p className="text-muted-foreground">{u.email}</p>
                  </div>
                  <StatusBadge status={u.role.type} />
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-500" />
              <h2 className="text-sm font-semibold">Security &amp; Audit Logs</h2>
            </div>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {auditLogs.map((a) => (
                <div key={a.id} className="rounded-lg border p-2.5 text-xs flex justify-between">
                  <div>
                    <span className="font-mono font-semibold">{a.action}</span>{' '}
                    <span className="text-muted-foreground">({a.resource})</span>
                    {a.user && <p className="text-[11px] text-muted-foreground">{a.user.email}</p>}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {new Date(a.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
              {auditLogs.length === 0 && (
                <p className="text-xs text-muted-foreground">No audit events recorded yet.</p>
              )}
            </div>
          </Card>
        </div>
      </div>
    </SidebarShell>
  );
}
