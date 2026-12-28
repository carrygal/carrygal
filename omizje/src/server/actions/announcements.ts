"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { fail, zodFail, type ActionState } from "@/lib/action";
import { announcementSchema } from "@/lib/validation";
import { publish } from "@/lib/realtime";
import { appUrl } from "@/lib/env";
import { announcementKindLabel } from "@/lib/constants";
import { assertOwnedEvent } from "@/server/access";
import { guarded, UserError } from "@/server/guard";
import { deliver, type DeliverySummary } from "@/server/notifications";
import { renderEmail } from "@/server/notifications/email";
import type { Event } from "@/lib/db/schema";

const audienceSchema = z.enum(["attending", "all", "pending"]);
export type Audience = z.infer<typeof audienceSchema>;

export type AnnouncementInput = z.input<typeof announcementSchema> & { audience: Audience };

function revalidate(eventId: string) {
  revalidatePath(`/dogodki/${eventId}`, "layout");
}

function statusesFor(audience: Audience) {
  if (audience === "attending") return ["yes", "maybe"] as const;
  if (audience === "pending") return ["pending"] as const;
  return ["yes", "maybe", "pending"] as const;
}

async function sendAnnouncement(event: Event, announcement: { id: string; kind: string; title: string; body: string }, audience: Audience) {
  const recipients = await db
    .select({ id: schema.invitations.id, name: schema.invitations.name, email: schema.invitations.email, token: schema.invitations.token })
    .from(schema.invitations)
    .where(and(eq(schema.invitations.eventId, event.id), inArray(schema.invitations.status, [...statusesFor(audience)])));
  return deliver({
    eventId: event.id,
    kind: "announcement",
    announcementId: announcement.id,
    recipients: recipients.map((r) => ({ invitationId: r.id, address: r.email, name: r.name })),
    build: (r) => {
      const inv = recipients.find((x) => x.id === r.invitationId)!;
      const { html, text } = renderEmail({
        heading: announcement.title,
        eyebrow: `${event.title} · ${announcementKindLabel(announcement.kind as never)}`,
        paragraphs: announcement.body.split(/\n{2,}/),
        cta: { label: "Odpri vabilo", url: `${appUrl()}/v/${inv.token}` },
        footer: `Organizator: ${event.organizerName}`,
      });
      return { subject: `${event.title}: ${announcement.title}`, html, text, replyTo: event.organizerEmail };
    },
  });
}

function deliveryMessage(summary: DeliverySummary) {
  if (!summary.configured) return "Obvestilo je objavljeno na vabilu. E-pošta ni bila poslana, ker pošiljanje na strežniku ni nastavljeno.";
  const parts = [`poslanih e-sporočil: ${summary.sent}`];
  if (summary.skipped) parts.push(`brez e-naslova: ${summary.skipped}`);
  if (summary.failed) parts.push(`neuspešnih: ${summary.failed}`);
  return `Obvestilo je objavljeno; ${parts.join(", ")}.`;
}

export async function createAnnouncementAction(eventId: string, input: AnnouncementInput): Promise<ActionState<DeliverySummary | null>> {
  return guarded<DeliverySummary | null>(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = announcementSchema.safeParse(input);
    const audience = audienceSchema.safeParse(input.audience);
    if (!parsed.success) return zodFail(parsed.error);
    if (!audience.success) return fail("Izberite prejemnike.");
    const { notifyEmail, ...data } = parsed.data;
    const [row] = await db.insert(schema.announcements).values({ ...data, eventId: event.id }).returning();
    await publish(event.id, "announcements");
    revalidate(event.id);
    if (!notifyEmail) return { ok: true, message: "Obvestilo je objavljeno na vabilu.", data: null };
    const summary = await sendAnnouncement(event, row, audience.data);
    return { ok: true, message: deliveryMessage(summary), data: summary };
  });
}

export async function updateAnnouncementAction(eventId: string, id: string, input: AnnouncementInput): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(id).success) return fail("Obvestilo ne obstaja.");
    const parsed = announcementSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error);
    const { notifyEmail, ...data } = parsed.data;
    const [row] = await db
      .update(schema.announcements)
      .set(data)
      .where(and(eq(schema.announcements.id, id), eq(schema.announcements.eventId, event.id)))
      .returning();
    if (!row) throw new UserError("Obvestilo ne obstaja več.");
    await publish(event.id, "announcements");
    revalidate(event.id);
    if (!notifyEmail) return { ok: true, message: "Obvestilo je posodobljeno." };
    const audience = audienceSchema.catch("attending").parse(input.audience);
    const summary = await sendAnnouncement(event, row, audience);
    return { ok: true, message: deliveryMessage(summary).replace("objavljeno", "posodobljeno") };
  });
}

export async function deleteAnnouncementAction(eventId: string, id: string): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(id).success) return fail("Obvestilo ne obstaja.");
    await db.delete(schema.announcements).where(and(eq(schema.announcements.id, id), eq(schema.announcements.eventId, event.id)));
    await publish(event.id, "announcements");
    revalidate(event.id);
    return { ok: true, message: "Obvestilo je izbrisano." };
  });
}

export async function togglePinAction(eventId: string, id: string, pinned: boolean): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(id).success) return fail("Obvestilo ne obstaja.");
    await db
      .update(schema.announcements)
      .set({ pinned })
      .where(and(eq(schema.announcements.id, id), eq(schema.announcements.eventId, event.id)));
    await publish(event.id, "announcements");
    revalidate(event.id);
    return { ok: true };
  });
}
