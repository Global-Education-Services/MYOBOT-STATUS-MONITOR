import { mutation, query } from './_generated/server';
import { v } from 'convex/values';

// ======================== SSL & DOMAINS ========================
export const listSsl = query({
  args: {},
  handler: async (ctx) => {
    const certs = await ctx.db.query('sslCertificates').collect();
    return Promise.all(
      certs.map(async (c) => {
        const m = await ctx.db.get(c.monitorId);
        return {
          ...c,
          id: c._id,
          expiresAt: c.expiresAt ? new Date(c.expiresAt).toISOString() : null,
          lastCheckedAt: new Date(c.lastCheckedAt).toISOString(),
          monitor: { id: c.monitorId, name: m?.name || 'Unknown', url: m?.url || '', status: m?.status || 'UP' },
        };
      })
    );
  },
});

export const listDomains = query({
  args: {},
  handler: async (ctx) => {
    const domains = await ctx.db.query('domains').collect();
    return Promise.all(
      domains.map(async (d) => {
        const m = await ctx.db.get(d.monitorId);
        return {
          ...d,
          id: d._id,
          expiresAt: d.expiresAt ? new Date(d.expiresAt).toISOString() : null,
          lastCheckedAt: new Date(d.lastCheckedAt).toISOString(),
          monitor: { id: d.monitorId, name: m?.name || 'Unknown', url: m?.url || '', status: m?.status || 'UP' },
        };
      })
    );
  },
});

// ======================== INCIDENTS ========================
export const listIncidents = query({
  args: { monitorId: v.optional(v.id('monitors')) },
  handler: async (ctx, { monitorId }) => {
    const incidents = monitorId
      ? await ctx.db
          .query('incidents')
          .withIndex('by_monitor_status', (q) => q.eq('monitorId', monitorId))
          .order('desc')
          .take(50)
      : await ctx.db.query('incidents').withIndex('by_startedAt').order('desc').take(100);

    return Promise.all(
      incidents.map(async (inc) => {
        const [m, updates] = await Promise.all([
          ctx.db.get(inc.monitorId),
          ctx.db
            .query('incidentUpdates')
            .withIndex('by_incident', (q) => q.eq('incidentId', inc._id))
            .order('asc')
            .collect(),
        ]);
        return {
          ...inc,
          id: inc._id,
          startedAt: new Date(inc.startedAt).toISOString(),
          resolvedAt: inc.resolvedAt ? new Date(inc.resolvedAt).toISOString() : null,
          monitor: { id: inc.monitorId, name: m?.name || 'Unknown', url: m?.url || '', status: m?.status || 'UP' },
          updates: updates.map((u) => ({
            ...u,
            id: u._id,
            createdAt: new Date(u.createdAt).toISOString(),
            user: u.userName ? { name: u.userName } : null,
          })),
        };
      })
    );
  },
});

export const createIncidentIfNoneOpen = mutation({
  args: {
    monitorId: v.id('monitors'),
    title: v.string(),
    severity: v.union(v.literal('CRITICAL'), v.literal('MAJOR'), v.literal('MINOR')),
    cause: v.optional(v.string()),
    message: v.string(),
    userName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('incidents')
      .withIndex('by_monitor_status', (q) => q.eq('monitorId', args.monitorId))
      .collect();
    const open = existing.find((i) => i.status !== 'RESOLVED');
    if (open) return { id: open._id, created: false };

    const now = Date.now();
    const id = await ctx.db.insert('incidents', {
      monitorId: args.monitorId,
      title: args.title,
      status: 'INVESTIGATING',
      severity: args.severity,
      startedAt: now,
      cause: args.cause,
      isAcknowledged: false,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('incidentUpdates', {
      incidentId: id,
      status: 'INVESTIGATING',
      message: args.message,
      userName: args.userName,
      createdAt: now,
    });
    return { id, created: true };
  },
});

export const updateIncident = mutation({
  args: {
    id: v.id('incidents'),
    status: v.union(
      v.literal('INVESTIGATING'),
      v.literal('IDENTIFIED'),
      v.literal('MONITORING'),
      v.literal('RESOLVED')
    ),
    message: v.string(),
    userName: v.optional(v.string()),
    isAcknowledged: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) return null;
    const now = Date.now();
    const isResolving = args.status === 'RESOLVED' && !existing.resolvedAt;
    const durationSeconds = isResolving
      ? Math.max(1, Math.round((now - existing.startedAt) / 1000))
      : existing.durationSeconds;

    await ctx.db.patch(args.id, {
      status: args.status,
      isAcknowledged: args.isAcknowledged ?? existing.isAcknowledged,
      resolvedAt: isResolving ? now : existing.resolvedAt,
      durationSeconds,
      updatedAt: now,
    });
    await ctx.db.insert('incidentUpdates', {
      incidentId: args.id,
      status: args.status,
      message: args.message,
      userName: args.userName,
      createdAt: now,
    });
    return { id: args.id, status: args.status };
  },
});

export const resolveOpenIncidentsForMonitor = mutation({
  args: { monitorId: v.id('monitors'), message: v.string() },
  handler: async (ctx, { monitorId, message }) => {
    const list = await ctx.db
      .query('incidents')
      .withIndex('by_monitor_status', (q) => q.eq('monitorId', monitorId))
      .collect();
    const now = Date.now();
    const resolvedIds: string[] = [];
    for (const inc of list) {
      if (inc.status === 'RESOLVED') continue;
      const durationSeconds = Math.max(1, Math.round((now - inc.startedAt) / 1000));
      await ctx.db.patch(inc._id, {
        status: 'RESOLVED',
        resolvedAt: now,
        durationSeconds,
        updatedAt: now,
      });
      await ctx.db.insert('incidentUpdates', {
        incidentId: inc._id,
        status: 'RESOLVED',
        message: `${message} (downtime: ${durationSeconds}s)`,
        createdAt: now,
      });
      resolvedIds.push(inc._id);
    }
    return resolvedIds;
  },
});

// ======================== MAINTENANCE ========================
export const listMaintenance = query({
  args: {},
  handler: async (ctx) => {
    const windows = await ctx.db.query('maintenanceWindows').order('desc').collect();
    return Promise.all(
      windows.map(async (w) => {
        const monitors = await Promise.all(
          w.monitorIds.map(async (mid) => {
            const m = await ctx.db.get(mid);
            return { monitor: { id: mid, name: m?.name || 'Unknown', url: m?.url || '' } };
          })
        );
        return {
          ...w,
          id: w._id,
          startTime: new Date(w.startTime).toISOString(),
          endTime: new Date(w.endTime).toISOString(),
          monitors,
        };
      })
    );
  },
});

export const createMaintenance = mutation({
  args: {
    title: v.string(),
    description: v.optional(v.string()),
    startTime: v.number(),
    endTime: v.number(),
    isRecurring: v.boolean(),
    recurrenceRule: v.optional(v.string()),
    suppressAlerts: v.boolean(),
    monitorIds: v.array(v.id('monitors')),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert('maintenanceWindows', {
      ...args,
      isActive: true,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const deleteMaintenance = mutation({
  args: { id: v.id('maintenanceWindows') },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
    return { ok: true };
  },
});

// ======================== NOTIFICATIONS ========================
export const listNotificationChannels = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('notificationChannels').order('desc').collect();
    return rows.map((r) => ({ ...r, id: r._id }));
  },
});

export const getNotificationChannel = query({
  args: { id: v.id('notificationChannels') },
  handler: async (ctx, { id }) => {
    const r = await ctx.db.get(id);
    return r ? { ...r, id: r._id } : null;
  },
});

export const createNotificationChannel = mutation({
  args: {
    name: v.string(),
    type: v.union(v.literal('SMTP'), v.literal('TELEGRAM'), v.literal('WEBHOOK'), v.literal('BROWSER')),
    isEnabled: v.boolean(),
    encryptedConfig: v.string(),
    publicSummary: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert('notificationChannels', { ...args, createdAt: Date.now() });
    const doc = await ctx.db.get(id);
    return { ...doc, id };
  },
});

export const deleteNotificationChannel = mutation({
  args: { id: v.id('notificationChannels') },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
    return { ok: true };
  },
});

export const listNotificationGroups = query({
  args: {},
  handler: async (ctx) => {
    const groups = await ctx.db.query('notificationGroups').order('desc').collect();
    return Promise.all(
      groups.map(async (g) => {
        const channels = await Promise.all(
          g.channelIds.map(async (cid) => {
            const c = await ctx.db.get(cid);
            return c ? { channel: { id: c._id, name: c.name, type: c.type, isEnabled: c.isEnabled, encryptedConfig: c.encryptedConfig } } : null;
          })
        );
        return {
          ...g,
          id: g._id,
          channels: channels.filter(Boolean),
        };
      })
    );
  },
});

export const createNotificationGroup = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    events: v.array(v.string()),
    channelIds: v.array(v.id('notificationChannels')),
    monitorIds: v.optional(v.array(v.id('monitors'))),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert('notificationGroups', {
      ...args,
      isEnabled: true,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const deleteNotificationGroup = mutation({
  args: { id: v.id('notificationGroups') },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
    return { ok: true };
  },
});

export const listNotificationLogs = query({
  args: {},
  handler: async (ctx) => {
    const logs = await ctx.db
      .query('notificationLogs')
      .withIndex('by_createdAt')
      .order('desc')
      .take(100);
    return logs.map((l) => ({
      ...l,
      id: l._id,
      createdAt: new Date(l.createdAt).toISOString(),
    }));
  },
});

export const createNotificationLog = mutation({
  args: {
    channelId: v.optional(v.id('notificationChannels')),
    monitorId: v.optional(v.id('monitors')),
    incidentId: v.optional(v.id('incidents')),
    event: v.string(),
    recipient: v.string(),
    subject: v.string(),
    payload: v.string(),
    status: v.union(v.literal('PENDING'), v.literal('SENT'), v.literal('FAILED'), v.literal('SUPPRESSED')),
    attempts: v.number(),
    errorMessage: v.optional(v.string()),
    sentAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    return ctx.db.insert('notificationLogs', { ...args, createdAt: Date.now() });
  },
});

// ======================== STATUS PAGES ========================
export const listStatusPages = query({
  args: {},
  handler: async (ctx) => {
    const pages = await ctx.db.query('statusPages').order('desc').collect();
    return Promise.all(
      pages.map(async (p) => {
        const services = await Promise.all(
          p.services.map(async (s, idx) => {
            const m = await ctx.db.get(s.monitorId);
            return {
              id: `${p._id}-${idx}`,
              ...s,
              monitor: { id: s.monitorId, name: m?.name || 'Unknown', url: m?.url || '', status: m?.status || 'UP', intervalSeconds: m?.intervalSeconds || 60, lastResponseTimeMs: m?.lastResponseTimeMs ?? null },
            };
          })
        );
        return { ...p, id: p._id, services };
      })
    );
  },
});

export const getStatusPageBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const p = await ctx.db
      .query('statusPages')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (!p) return null;
    const services = await Promise.all(
      p.services.map(async (s, idx) => {
        const m = await ctx.db.get(s.monitorId);
        return {
          id: `${p._id}-${idx}`,
          ...s,
          monitor: {
            id: s.monitorId,
            name: m?.name || 'Unknown',
            status: m?.status || 'UP',
            intervalSeconds: m?.intervalSeconds || 60,
            lastResponseTimeMs: m?.lastResponseTimeMs ?? null,
          },
        };
      })
    );
    return { ...p, id: p._id, services };
  },
});

export const createStatusPage = mutation({
  args: {
    name: v.string(),
    slug: v.string(),
    customDomain: v.optional(v.string()),
    description: v.optional(v.string()),
    brandColor: v.string(),
    isPublic: v.boolean(),
    showUptime: v.boolean(),
    showIncidents: v.boolean(),
    services: v.array(
      v.object({
        monitorId: v.id('monitors'),
        groupName: v.string(),
        displayName: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert('statusPages', { ...args, createdAt: Date.now() });
    return { id };
  },
});

export const deleteStatusPage = mutation({
  args: { id: v.id('statusPages') },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
    return { ok: true };
  },
});

// ======================== REPORTS, USERS, AUDIT, SETTINGS ========================
export const listScheduledReports = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('scheduledReports').order('desc').collect();
    return rows.map((r) => ({ ...r, id: r._id }));
  },
});

export const createScheduledReport = mutation({
  args: {
    name: v.string(),
    frequency: v.union(v.literal('DAILY'), v.literal('WEEKLY'), v.literal('MONTHLY'), v.literal('ANNUAL')),
    recipients: v.array(v.string()),
    format: v.string(),
    includeSsl: v.boolean(),
    includeDomain: v.boolean(),
    nextRunAt: v.number(),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert('scheduledReports', {
      ...args,
      isEnabled: true,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query('users').order('desc').collect();
    return users.map((u) => ({
      id: u._id,
      email: u.email,
      name: u.name,
      isActive: u.isActive,
      role: { type: u.role, name: u.role },
    }));
  },
});

export const createUser = mutation({
  args: {
    email: v.string(),
    name: v.string(),
    passwordHash: v.string(),
    role: v.union(v.literal('ADMIN'), v.literal('MANAGER'), v.literal('READ_ONLY')),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert('users', {
      ...args,
      isActive: true,
      createdAt: Date.now(),
    });
    return { id, email: args.email, name: args.name, role: { type: args.role, name: args.role } };
  },
});

export const listAuditLogs = query({
  args: {},
  handler: async (ctx) => {
    const logs = await ctx.db.query('auditLogs').withIndex('by_createdAt').order('desc').take(150);
    return logs.map((l) => ({
      ...l,
      id: l._id,
      createdAt: new Date(l.createdAt).toISOString(),
      user: l.userEmail ? { email: l.userEmail, name: l.userEmail } : null,
    }));
  },
});

export const createAuditLog = mutation({
  args: {
    userEmail: v.optional(v.string()),
    action: v.string(),
    resource: v.string(),
    resourceId: v.optional(v.string()),
    details: v.optional(v.any()),
    ipAddress: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return ctx.db.insert('auditLogs', { ...args, createdAt: Date.now() });
  },
});

export const listSettings = query({
  args: {},
  handler: async (ctx) => {
    return ctx.db.query('applicationSettings').collect();
  },
});

export const upsertSetting = mutation({
  args: { key: v.string(), value: v.any(), description: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('applicationSettings')
      .withIndex('by_key', (q) => q.eq('key', args.key))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        value: args.value,
        description: args.description,
        updatedAt: Date.now(),
      });
      return { ...existing, value: args.value };
    }
    const id = await ctx.db.insert('applicationSettings', { ...args, updatedAt: Date.now() });
    return ctx.db.get(id);
  },
});
