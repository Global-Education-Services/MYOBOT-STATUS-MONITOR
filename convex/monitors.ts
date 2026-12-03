import { mutation, query } from './_generated/server';
import { v } from 'convex/values';

export const list = query({
  args: {},
  handler: async (ctx) => {
    const monitors = await ctx.db.query('monitors').order('desc').collect();
    return Promise.all(
      monitors.map(async (m) => {
        const ssl = await ctx.db
          .query('sslCertificates')
          .withIndex('by_monitor', (q) => q.eq('monitorId', m._id))
          .unique();
        const domain = await ctx.db
          .query('domains')
          .withIndex('by_monitor', (q) => q.eq('monitorId', m._id))
          .unique();
        return {
          ...m,
          id: m._id,
          lastCheckAt: m.lastCheckAt ? new Date(m.lastCheckAt).toISOString() : null,
          nextCheckAt: new Date(m.nextCheckAt).toISOString(),
          sslCertificate: ssl
            ? {
                ...ssl,
                id: ssl._id,
                expiresAt: ssl.expiresAt ? new Date(ssl.expiresAt).toISOString() : null,
              }
            : null,
          domain: domain
            ? {
                ...domain,
                id: domain._id,
                expiresAt: domain.expiresAt ? new Date(domain.expiresAt).toISOString() : null,
              }
            : null,
        };
      })
    );
  },
});

export const getById = query({
  args: { id: v.id('monitors') },
  handler: async (ctx, { id }) => {
    const m = await ctx.db.get(id);
    if (!m) return null;
    const ssl = await ctx.db
      .query('sslCertificates')
      .withIndex('by_monitor', (q) => q.eq('monitorId', m._id))
      .unique();
    const domain = await ctx.db
      .query('domains')
      .withIndex('by_monitor', (q) => q.eq('monitorId', m._id))
      .unique();
    return {
      ...m,
      id: m._id,
      lastCheckAt: m.lastCheckAt ? new Date(m.lastCheckAt).toISOString() : null,
      sslCertificate: ssl
        ? {
            ...ssl,
            id: ssl._id,
            expiresAt: ssl.expiresAt ? new Date(ssl.expiresAt).toISOString() : null,
          }
        : null,
      domain: domain
        ? {
            ...domain,
            id: domain._id,
            expiresAt: domain.expiresAt ? new Date(domain.expiresAt).toISOString() : null,
          }
        : null,
    };
  },
});

export const listDue = query({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    const all = await ctx.db
      .query('monitors')
      .withIndex('by_nextCheckAt', (q) => q.lte('nextCheckAt', now))
      .collect();
    return all
      .filter((m) => m.status !== 'PAUSED')
      .map((m) => ({ ...m, id: m._id }));
  },
});

export const getChecks = query({
  args: { monitorId: v.id('monitors'), from: v.number(), to: v.number() },
  handler: async (ctx, { monitorId, from, to }) => {
    const checks = await ctx.db
      .query('monitorChecks')
      .withIndex('by_monitor_timestamp', (q) =>
        q.eq('monitorId', monitorId).gte('timestamp', from).lte('timestamp', to)
      )
      .order('desc')
      .take(2000);
    return checks.map((c) => ({
      ...c,
      id: c._id,
      timestamp: new Date(c.timestamp).toISOString(),
    }));
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    url: v.string(),
    method: v.union(v.literal('GET'), v.literal('HEAD'), v.literal('POST')),
    intervalSeconds: v.number(),
    timeoutMs: v.number(),
    expectedStatusCode: v.number(),
    expectedKeyword: v.optional(v.string()),
    headers: v.optional(v.any()),
    body: v.optional(v.string()),
    followRedirects: v.boolean(),
    verifySsl: v.boolean(),
    responseThresholdMs: v.number(),
    failureThreshold: v.number(),
    recoveryThreshold: v.number(),
    allowInternal: v.boolean(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const id = await ctx.db.insert('monitors', {
      ...args,
      status: 'UP',
      consecutiveFailures: 0,
      consecutiveSuccesses: 0,
      nextCheckAt: now,
      createdAt: now,
      updatedAt: now,
    });
    const doc = await ctx.db.get(id);
    return { ...doc, id };
  },
});

export const update = mutation({
  args: {
    id: v.id('monitors'),
    patch: v.any(),
  },
  handler: async (ctx, { id, patch }) => {
    await ctx.db.patch(id, { ...patch, updatedAt: Date.now() });
    const doc = await ctx.db.get(id);
    return doc ? { ...doc, id: doc._id } : null;
  },
});

export const remove = mutation({
  args: { id: v.id('monitors') },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
    return { ok: true };
  },
});

export const recordCheck = mutation({
  args: {
    monitorId: v.id('monitors'),
    timestamp: v.number(),
    statusCode: v.optional(v.number()),
    responseTimeMs: v.optional(v.number()),
    responseSize: v.optional(v.number()),
    errorDetails: v.optional(v.string()),
    result: v.union(
      v.literal('SUCCESS'),
      v.literal('FAILED'),
      v.literal('DEGRADED'),
      v.literal('TIMEOUT'),
      v.literal('SSL_ERROR'),
      v.literal('KEYWORD_MISMATCH'),
      v.literal('STATUS_MISMATCH'),
      v.literal('SSRF_BLOCKED')
    ),
    location: v.string(),
    isMaintenance: v.boolean(),
    nextStatus: v.union(
      v.literal('UP'),
      v.literal('DOWN'),
      v.literal('DEGRADED'),
      v.literal('PAUSED'),
      v.literal('MAINTENANCE')
    ),
    consecutiveFailures: v.number(),
    consecutiveSuccesses: v.number(),
    nextCheckAt: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert('monitorChecks', {
      monitorId: args.monitorId,
      timestamp: args.timestamp,
      statusCode: args.statusCode,
      responseTimeMs: args.responseTimeMs,
      responseSize: args.responseSize,
      errorDetails: args.errorDetails,
      result: args.result,
      location: args.location,
      isMaintenance: args.isMaintenance,
    });

    await ctx.db.patch(args.monitorId, {
      status: args.nextStatus,
      consecutiveFailures: args.consecutiveFailures,
      consecutiveSuccesses: args.consecutiveSuccesses,
      lastCheckAt: args.timestamp,
      nextCheckAt: args.nextCheckAt,
      lastResponseTimeMs: args.responseTimeMs,
      lastStatusCode: args.statusCode,
      lastError: args.errorDetails,
      updatedAt: args.timestamp,
    });
  },
});

export const upsertSsl = mutation({
  args: {
    monitorId: v.id('monitors'),
    isValid: v.boolean(),
    hostnameVerified: v.boolean(),
    issuer: v.optional(v.string()),
    subject: v.optional(v.string()),
    validFrom: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    daysRemaining: v.optional(v.number()),
    serialNumber: v.optional(v.string()),
    fingerprint256: v.optional(v.string()),
    chain: v.optional(v.any()),
    errorDetails: v.optional(v.string()),
    lastWarnedDays: v.optional(v.number()),
    lastCheckedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('sslCertificates')
      .withIndex('by_monitor', (q) => q.eq('monitorId', args.monitorId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, args);
      return existing._id;
    }
    return ctx.db.insert('sslCertificates', args);
  },
});

export const upsertDomain = mutation({
  args: {
    monitorId: v.id('monitors'),
    domainName: v.string(),
    registrar: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    daysRemaining: v.optional(v.number()),
    registrationStatus: v.optional(v.string()),
    verificationStatus: v.string(),
    lookupSource: v.optional(v.string()),
    rawSummary: v.optional(v.any()),
    errorDetails: v.optional(v.string()),
    lastWarnedDays: v.optional(v.number()),
    lastCheckedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('domains')
      .withIndex('by_monitor', (q) => q.eq('monitorId', args.monitorId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, args);
      return existing._id;
    }
    return ctx.db.insert('domains', args);
  },
});

export const cleanupOldChecks = mutation({
  args: { cutoffMs: v.number() },
  handler: async (ctx, { cutoffMs }) => {
    const old = await ctx.db
      .query('monitorChecks')
      .withIndex('by_timestamp', (q) => q.lt('timestamp', cutoffMs))
      .take(500);
    for (const c of old) {
      await ctx.db.delete(c._id);
    }
    return old.length;
  },
});
