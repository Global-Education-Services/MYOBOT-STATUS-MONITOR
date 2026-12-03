import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { DeliveryStatus, NotificationChannelType, NotificationEvent } from '@prisma/client';
import { prisma } from '../prisma';
import { decryptSecret } from '../crypto';
import { validateMonitorUrl } from '../ssrf';

export interface NotificationJobPayload {
  monitorId?: string;
  incidentId?: string | null;
  event: NotificationEvent;
  details: Record<string, unknown>;
  channelIdOverride?: string;
}

export function renderNotificationMessage(
  event: NotificationEvent,
  details: Record<string, unknown>
): { subject: string; text: string; html: string } {
  const monitorName = String(details.monitorName || 'Website');
  const monitorUrl = String(details.monitorUrl || '');
  const errorDetails = details.errorDetails ? String(details.errorDetails) : 'N/A';
  const timestamp = String(details.timestamp || new Date().toISOString());

  const labels: Record<NotificationEvent, string> = {
    MONITOR_DOWN: `🔴 DOWN: ${monitorName}`,
    MONITOR_RECOVERED: `🟢 RECOVERED: ${monitorName}`,
    MONITOR_DEGRADED: `🟡 DEGRADED: ${monitorName}`,
    SSL_EXPIRING: `🔒 SSL EXPIRING SOON: ${monitorName}`,
    SSL_FAILED: `⚠️ SSL VERIFICATION FAILED: ${monitorName}`,
    DOMAIN_EXPIRING: `🌐 DOMAIN EXPIRING SOON: ${monitorName}`,
    INCIDENT_CREATED: `🚨 INCIDENT CREATED: ${monitorName}`,
    INCIDENT_RESOLVED: `✅ INCIDENT RESOLVED: ${monitorName}`,
  };

  const subject = `[MYOBOT STATUS MONITOR] ${labels[event] || event}`;
  const text = [
    `Event: ${event}`,
    `Website: ${monitorName} (${monitorUrl})`,
    `Details: ${errorDetails}`,
    `Time: ${timestamp}`,
    `---`,
    `MYOBOT STATUS MONITOR`,
  ].join('\n');

  const html = `
    <div style="font-family: Inter, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
      <h2 style="margin: 0 0 12px 0; color: #111827;">${labels[event] || event}</h2>
      <p style="margin: 4px 0; color: #374151;"><strong>Monitor:</strong> ${monitorName}</p>
      <p style="margin: 4px 0; color: #374151;"><strong>URL:</strong> ${monitorUrl}</p>
      <p style="margin: 4px 0; color: #374151;"><strong>Details:</strong> ${errorDetails}</p>
      <p style="margin: 4px 0; color: #6b7280; font-size: 12px;">Timestamp: ${timestamp}</p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 16px 0;" />
      <p style="margin: 0; color: #9ca3af; font-size: 12px;">Sent by MYOBOT STATUS MONITOR</p>
    </div>
  `;

  return { subject, text, html };
}

export async function deliverToChannel(
  channel: {
    id: string;
    name: string;
    type: NotificationChannelType;
    encryptedConfig: string;
  },
  payload: NotificationJobPayload
): Promise<{ success: boolean; recipient: string; error?: string }> {
  const { subject, text, html } = renderNotificationMessage(payload.event, payload.details);
  const config = decryptSecret<Record<string, unknown>>(channel.encryptedConfig);

  let recipient = channel.name;

  try {
    if (channel.type === NotificationChannelType.SMTP) {
      const to = Array.isArray(config.recipients)
        ? config.recipients.join(', ')
        : String(config.to || '');
      recipient = to || 'smtp-recipient';

      const transporter = nodemailer.createTransport({
        host: String(config.host || process.env.SMTP_HOST || ''),
        port: Number(config.port || process.env.SMTP_PORT || 587),
        secure: Boolean(config.secure),
        auth:
          config.user && config.pass
            ? { user: String(config.user), pass: String(config.pass) }
            : undefined,
      });

      await transporter.sendMail({
        from: String(config.from || process.env.SMTP_FROM || 'alerts@myobot.local'),
        to: recipient,
        subject,
        text,
        html,
      });
      return { success: true, recipient };
    }

    if (channel.type === NotificationChannelType.TELEGRAM) {
      const botToken = String(config.botToken || '');
      const chatId = String(config.chatId || '');
      recipient = `telegram:${chatId}`;

      const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `${subject}\n\n${text}`,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        return { success: false, recipient, error: `Telegram API ${res.status}: ${body}` };
      }
      return { success: true, recipient };
    }

    if (channel.type === NotificationChannelType.WEBHOOK) {
      const webhookUrl = String(config.url || '');
      recipient = webhookUrl;

      const ssrfCheck = await validateMonitorUrl(webhookUrl, { allowInternal: false });
      if (!ssrfCheck.allowed) {
        return { success: false, recipient, error: `Webhook blocked by SSRF: ${ssrfCheck.reason}` };
      }

      const bodyStr = JSON.stringify({
        event: payload.event,
        subject,
        monitorId: payload.monitorId,
        incidentId: payload.incidentId,
        details: payload.details,
        sentAt: new Date().toISOString(),
      });

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'MYOBOT-Status-Monitor-Webhook/1.0',
      };

      if (config.secret) {
        const sig = crypto
          .createHmac('sha256', String(config.secret))
          .update(bodyStr)
          .digest('hex');
        headers['X-Myobot-Signature'] = `sha256=${sig}`;
      }

      const res = await fetch(webhookUrl, { method: 'POST', headers, body: bodyStr });
      if (!res.ok) {
        return { success: false, recipient, error: `Webhook returned HTTP ${res.status}` };
      }
      return { success: true, recipient };
    }

    if (channel.type === NotificationChannelType.BROWSER) {
      recipient = 'browser-dashboard';
      return { success: true, recipient };
    }

    return { success: false, recipient, error: `Unsupported channel type: ${channel.type}` };
  } catch (err) {
    return {
      success: false,
      recipient,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function processNotificationJob(payload: NotificationJobPayload): Promise<void> {
  const { subject, text } = renderNotificationMessage(payload.event, payload.details);
  const { convexApi, getConvexClient } = await import('../convex-client');
  const convex = getConvexClient();

  if (payload.channelIdOverride) {
    const channel = (await convex.query(convexApi.operations.getNotificationChannel, {
      id: payload.channelIdOverride,
    })) as {
      id: string;
      name: string;
      type: NotificationChannelType;
      encryptedConfig: string;
    } | null;
    if (!channel) return;

    const outcome = await deliverToChannel(channel, payload);
    await convex.mutation(convexApi.operations.createNotificationLog, {
      channelId: channel.id,
      monitorId: payload.monitorId,
      incidentId: payload.incidentId ?? undefined,
      event: payload.event,
      recipient: outcome.recipient,
      subject,
      payload: text,
      status: outcome.success ? DeliveryStatus.SENT : DeliveryStatus.FAILED,
      attempts: 1,
      errorMessage: outcome.error,
      sentAt: outcome.success ? Date.now() : undefined,
    });
    if (!outcome.success) {
      throw new Error(outcome.error || 'Notification delivery failed');
    }
    return;
  }

  const groups = (await convex.query(convexApi.operations.listNotificationGroups, {})) as Array<{
    isEnabled: boolean;
    events: string[];
    monitorIds?: string[];
    channels: Array<{
      channel: {
        id: string;
        name: string;
        type: NotificationChannelType;
        isEnabled: boolean;
        encryptedConfig: string;
      };
    }>;
  }>;

  const matching = groups.filter(
    (g) =>
      g.isEnabled &&
      g.events.includes(payload.event) &&
      (!payload.monitorId ||
        !g.monitorIds ||
        g.monitorIds.length === 0 ||
        g.monitorIds.includes(payload.monitorId))
  );

  const seenChannelIds = new Set<string>();
  const channelsToNotify = [];
  for (const g of matching) {
    for (const cLink of g.channels) {
      if (cLink.channel?.isEnabled && !seenChannelIds.has(cLink.channel.id)) {
        seenChannelIds.add(cLink.channel.id);
        channelsToNotify.push(cLink.channel);
      }
    }
  }

  for (const channel of channelsToNotify) {
    const outcome = await deliverToChannel(channel, payload);
    await convex.mutation(convexApi.operations.createNotificationLog, {
      channelId: channel.id,
      monitorId: payload.monitorId,
      incidentId: payload.incidentId ?? undefined,
      event: payload.event,
      recipient: outcome.recipient,
      subject,
      payload: text,
      status: outcome.success ? DeliveryStatus.SENT : DeliveryStatus.FAILED,
      attempts: 1,
      errorMessage: outcome.error,
      sentAt: outcome.success ? Date.now() : undefined,
    });
  }
}
