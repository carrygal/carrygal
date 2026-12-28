import "server-only";
import { db, schema } from "@/lib/db";
import { emailConfigured, sendEmail, type EmailMessage } from "./email";

/**
 * Notification architecture. Each channel declares whether it is configured; deliveries are
 * recorded per recipient with an honest status, so the UI never claims a message was sent
 * when no provider accepted it. New channels (SMS, push, …) implement `NotificationChannel`.
 */

export type ChannelId = "email";

export interface NotificationChannel {
  id: ChannelId;
  label: string;
  isConfigured(): boolean;
  send(recipient: string, message: Omit<EmailMessage, "to">): Promise<void>;
}

const emailChannel: NotificationChannel = {
  id: "email",
  label: "E-pošta",
  isConfigured: emailConfigured,
  send: (to, message) => sendEmail({ ...message, to }),
};

export const channels: NotificationChannel[] = [emailChannel];

export function channelStatus() {
  return channels.map((c) => ({ id: c.id, label: c.label, configured: c.isConfigured() }));
}

export type DeliveryRecipient = { invitationId: string | null; address: string | null; name?: string };
export type DeliverySummary = { sent: number; failed: number; skipped: number; configured: boolean };

export async function deliver(params: {
  eventId: string;
  kind: "announcement" | "rsvp_reminder" | "invitation";
  announcementId?: string | null;
  recipients: DeliveryRecipient[];
  build: (r: DeliveryRecipient) => Omit<EmailMessage, "to">;
}): Promise<DeliverySummary> {
  const channel = emailChannel;
  const summary: DeliverySummary = { sent: 0, failed: 0, skipped: 0, configured: channel.isConfigured() };
  if (!summary.configured) return summary;

  const rows: (typeof schema.notificationDeliveries.$inferInsert)[] = [];
  for (const r of params.recipients) {
    if (!r.address) {
      summary.skipped++;
      continue;
    }
    try {
      await channel.send(r.address, params.build(r));
      summary.sent++;
      rows.push({ eventId: params.eventId, announcementId: params.announcementId ?? null, invitationId: r.invitationId, channel: channel.id, kind: params.kind, recipient: r.address, status: "sent" });
    } catch (err) {
      summary.failed++;
      rows.push({
        eventId: params.eventId, announcementId: params.announcementId ?? null, invitationId: r.invitationId, channel: channel.id, kind: params.kind, recipient: r.address, status: "failed",
        error: err instanceof Error ? err.message.slice(0, 500) : "Neznana napaka",
      });
    }
  }
  if (rows.length) await db.insert(schema.notificationDeliveries).values(rows);
  return summary;
}
