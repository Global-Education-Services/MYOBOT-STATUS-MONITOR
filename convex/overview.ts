import { query } from './_generated/server';
import { v } from 'convex/values';

export const getDashboardData = query({
  args: { from: v.number(), to: v.number() },
  handler: async (ctx, { from, to }) => {
    const [monitors, checks, incidents, sslCerts, domains] = await Promise.all([
      ctx.db.query('monitors').collect(),
      ctx.db
        .query('monitorChecks')
        .withIndex('by_timestamp', (q) => q.gte('timestamp', from).lte('timestamp', to))
        .order('asc')
        .take(5000),
      ctx.db.query('incidents').withIndex('by_startedAt').order('desc').take(50),
      ctx.db.query('sslCertificates').collect(),
      ctx.db.query('domains').collect(),
    ]);

    const monitorMap = new Map(monitors.map((m) => [m._id, m]));

    const recentChecksRaw = [...checks].reverse().slice(0, 20);
    const recentChecks = recentChecksRaw.map((c) => {
      const m = monitorMap.get(c.monitorId);
      return {
        ...c,
        id: c._id,
        timestamp: new Date(c.timestamp).toISOString(),
        monitor: { id: c.monitorId, name: m?.name || 'Unknown', url: m?.url || '' },
      };
    });

    const recentIncidents = incidents.slice(0, 10).map((inc) => {
      const m = monitorMap.get(inc.monitorId);
      return {
        ...inc,
        id: inc._id,
        startedAt: new Date(inc.startedAt).toISOString(),
        monitor: { id: inc.monitorId, name: m?.name || 'Unknown', url: m?.url || '' },
      };
    });

    const expiringSsl = sslCerts
      .filter((s) => !s.isValid || (s.daysRemaining !== undefined && s.daysRemaining <= 30))
      .slice(0, 10)
      .map((s) => {
        const m = monitorMap.get(s.monitorId);
        return {
          ...s,
          id: s._id,
          monitor: { id: s.monitorId, name: m?.name || 'Unknown', url: m?.url || '' },
        };
      });

    const expiringDomains = domains
      .filter((d) => d.daysRemaining !== undefined && d.daysRemaining <= 30)
      .slice(0, 10)
      .map((d) => {
        const m = monitorMap.get(d.monitorId);
        return {
          ...d,
          id: d._id,
          monitor: { id: d.monitorId, name: m?.name || 'Unknown', url: m?.url || '' },
        };
      });

    return {
      monitors: monitors.map((m) => ({
        ...m,
        id: m._id,
        lastCheckAt: m.lastCheckAt ? new Date(m.lastCheckAt).toISOString() : null,
      })),
      checks: checks.map((c) => ({
        monitorId: c.monitorId,
        timestamp: new Date(c.timestamp).toISOString(),
        result: c.result,
        responseTimeMs: c.responseTimeMs ?? null,
        isMaintenance: c.isMaintenance,
      })),
      activeIncidents: incidents.filter((i) => i.status !== 'RESOLVED').length,
      recentIncidents,
      recentChecks,
      expiringSsl,
      expiringDomains,
    };
  },
});
