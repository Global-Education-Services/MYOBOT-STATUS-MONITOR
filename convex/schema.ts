import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  roles: defineTable({
    name: v.string(),
    type: v.union(v.literal('ADMIN'), v.literal('MANAGER'), v.literal('READ_ONLY')),
    description: v.optional(v.string()),
    permissions: v.array(v.string()),
  }).index('by_type', ['type']),

  users: defineTable({
    email: v.string(),
    name: v.string(),
    passwordHash: v.string(),
    isActive: v.boolean(),
    role: v.union(v.literal('ADMIN'), v.literal('MANAGER'), v.literal('READ_ONLY')),
    lastLoginAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index('by_email', ['email']),

  monitors: defineTable({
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
    status: v.union(
      v.literal('UP'),
      v.literal('DOWN'),
      v.literal('DEGRADED'),
      v.literal('PAUSED'),
      v.literal('MAINTENANCE')
    ),
    consecutiveFailures: v.number(),
    consecutiveSuccesses: v.number(),
    lastCheckAt: v.optional(v.number()),
    nextCheckAt: v.number(),
    lastResponseTimeMs: v.optional(v.number()),
    lastStatusCode: v.optional(v.number()),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_status', ['status'])
    .index('by_nextCheckAt', ['nextCheckAt']),

  monitorChecks: defineTable({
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
  })
    .index('by_monitor_timestamp', ['monitorId', 'timestamp'])
    .index('by_timestamp', ['timestamp']),

  incidents: defineTable({
    monitorId: v.id('monitors'),
    title: v.string(),
    status: v.union(
      v.literal('INVESTIGATING'),
      v.literal('IDENTIFIED'),
      v.literal('MONITORING'),
      v.literal('RESOLVED')
    ),
    severity: v.union(v.literal('CRITICAL'), v.literal('MAJOR'), v.literal('MINOR')),
    startedAt: v.number(),
    resolvedAt: v.optional(v.number()),
    durationSeconds: v.optional(v.number()),
    cause: v.optional(v.string()),
    isAcknowledged: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_monitor_status', ['monitorId', 'status'])
    .index('by_startedAt', ['startedAt']),

  incidentUpdates: defineTable({
    incidentId: v.id('incidents'),
    status: v.union(
      v.literal('INVESTIGATING'),
      v.literal('IDENTIFIED'),
      v.literal('MONITORING'),
      v.literal('RESOLVED')
    ),
    message: v.string(),
    userName: v.optional(v.string()),
    createdAt: v.number(),
  }).index('by_incident', ['incidentId', 'createdAt']),

  sslCertificates: defineTable({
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
  })
    .index('by_monitor', ['monitorId'])
    .index('by_daysRemaining', ['daysRemaining']),

  domains: defineTable({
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
  })
    .index('by_monitor', ['monitorId'])
    .index('by_daysRemaining', ['daysRemaining']),

  maintenanceWindows: defineTable({
    title: v.string(),
    description: v.optional(v.string()),
    startTime: v.number(),
    endTime: v.number(),
    isRecurring: v.boolean(),
    recurrenceRule: v.optional(v.string()),
    suppressAlerts: v.boolean(),
    isActive: v.boolean(),
    monitorIds: v.array(v.id('monitors')),
    createdAt: v.number(),
  }).index('by_endTime', ['endTime']),

  notificationChannels: defineTable({
    name: v.string(),
    type: v.union(
      v.literal('SMTP'),
      v.literal('TELEGRAM'),
      v.literal('WEBHOOK'),
      v.literal('BROWSER')
    ),
    isEnabled: v.boolean(),
    encryptedConfig: v.string(),
    publicSummary: v.optional(v.any()),
    createdAt: v.number(),
  }),

  notificationGroups: defineTable({
    name: v.string(),
    description: v.optional(v.string()),
    events: v.array(v.string()),
    channelIds: v.array(v.id('notificationChannels')),
    monitorIds: v.optional(v.array(v.id('monitors'))),
    isEnabled: v.boolean(),
    createdAt: v.number(),
  }),

  notificationLogs: defineTable({
    channelId: v.optional(v.id('notificationChannels')),
    monitorId: v.optional(v.id('monitors')),
    incidentId: v.optional(v.id('incidents')),
    event: v.string(),
    recipient: v.string(),
    subject: v.string(),
    payload: v.string(),
    status: v.union(
      v.literal('PENDING'),
      v.literal('SENT'),
      v.literal('FAILED'),
      v.literal('SUPPRESSED')
    ),
    attempts: v.number(),
    errorMessage: v.optional(v.string()),
    sentAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index('by_createdAt', ['createdAt']),

  statusPages: defineTable({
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
    createdAt: v.number(),
  }).index('by_slug', ['slug']),

  auditLogs: defineTable({
    userEmail: v.optional(v.string()),
    action: v.string(),
    resource: v.string(),
    resourceId: v.optional(v.string()),
    details: v.optional(v.any()),
    ipAddress: v.optional(v.string()),
    createdAt: v.number(),
  }).index('by_createdAt', ['createdAt']),

  applicationSettings: defineTable({
    key: v.string(),
    value: v.any(),
    description: v.optional(v.string()),
    updatedAt: v.number(),
  }).index('by_key', ['key']),

  scheduledReports: defineTable({
    name: v.string(),
    frequency: v.union(
      v.literal('DAILY'),
      v.literal('WEEKLY'),
      v.literal('MONTHLY'),
      v.literal('ANNUAL')
    ),
    recipients: v.array(v.string()),
    format: v.string(),
    includeSsl: v.boolean(),
    includeDomain: v.boolean(),
    isEnabled: v.boolean(),
    lastSentAt: v.optional(v.number()),
    nextRunAt: v.number(),
    createdAt: v.number(),
  }),
});
