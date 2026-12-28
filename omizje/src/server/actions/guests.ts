"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNotNull, isNull, sql as dsql } from "drizzle-orm";
import { z } from "zod";
import { db, schema, type Tx } from "@/lib/db";
import { fail, type ActionState } from "@/lib/action";
import { dietaryValues, guestSchema, optionalText, requiredText } from "@/lib/validation";
import { generateToken } from "@/lib/tokens";
import { publish } from "@/lib/realtime";
import { appUrl } from "@/lib/env";
import { formatDateLong, formatTimeRange } from "@/lib/format";
import { assertOwnedEvent } from "@/server/access";
import { guarded, UserError } from "@/server/guard";
import { deliver } from "@/server/notifications";
import { renderEmail } from "@/server/notifications/email";
import type { InvitationStatus } from "@/lib/db/schema";

const memberSchema = z.object({
  id: z.uuid().nullable().optional(),
  name: requiredText(120),
  isChild: z.boolean(),
  dietary: z.array(z.enum(dietaryValues)).default([]),
  allergies: optionalText(300),
});

const guestPayloadSchema = guestSchema.extend({
  members: z.array(memberSchema).min(1, { error: "Na vabilu mora biti vsaj ena oseba." }).max(30),
});

export type GuestPayload = z.input<typeof guestPayloadSchema>;

const idsSchema = z.array(z.uuid()).min(1).max(1000);

function revalidateEvent(eventId: string) {
  revalidatePath(`/dogodki/${eventId}`, "layout");
  revalidatePath("/pregled");
}

async function assertGroup(tx: Tx | typeof db, eventId: string, groupId: string | null) {
  if (!groupId) return null;
  const [g] = await tx
    .select({ id: schema.guestGroups.id })
    .from(schema.guestGroups)
    .where(and(eq(schema.guestGroups.id, groupId), eq(schema.guestGroups.eventId, eventId)));
  if (!g) throw new UserError("Izbrana skupina ne obstaja.");
  return g.id;
}

/**
 * Applies an organizer-set status (e.g. the guest answered by phone) and keeps seating
 * and contributions consistent with it.
 */
async function applyStatus(tx: Tx, invitationIds: string[], status: InvitationStatus) {
  if (!invitationIds.length) return;
  await tx
    .update(schema.invitations)
    .set({ status, respondedAt: status === "pending" ? null : new Date() })
    .where(inArray(schema.invitations.id, invitationIds));
  if (status === "yes" || status === "maybe") {
    await tx
      .update(schema.attendees)
      .set({ attending: true })
      .where(and(inArray(schema.attendees.invitationId, invitationIds), isNull(schema.attendees.attending)));
  } else {
    const people = await tx.select({ id: schema.attendees.id }).from(schema.attendees).where(inArray(schema.attendees.invitationId, invitationIds));
    if (people.length) await tx.delete(schema.seatAssignments).where(inArray(schema.seatAssignments.attendeeId, people.map((p) => p.id)));
    if (status === "no") {
      await tx.update(schema.attendees).set({ attending: false }).where(inArray(schema.attendees.invitationId, invitationIds));
      await tx.delete(schema.contributionClaims).where(inArray(schema.contributionClaims.invitationId, invitationIds));
    } else {
      await tx.update(schema.attendees).set({ attending: null }).where(inArray(schema.attendees.invitationId, invitationIds));
    }
  }
}

export async function createGuestAction(eventId: string, payload: GuestPayload): Promise<ActionState<{ id: string; token: string }>> {
  return guarded<{ id: string; token: string }>(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = guestPayloadSchema.safeParse(payload);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Preverite vnesene podatke.");
    const { members, status, ...data } = parsed.data;
    const id = randomUUID();
    const token = generateToken();
    await db.transaction(async (tx) => {
      const groupId = await assertGroup(tx, event.id, data.groupId);
      await tx.insert(schema.invitations).values({ ...data, groupId, id, token, eventId: event.id, status: "pending", source: "organizer" });
      await tx.insert(schema.attendees).values(
        members.map((m, i) => ({
          invitationId: id,
          eventId: event.id,
          name: m.name,
          isChild: m.isChild,
          isPrimary: i === 0,
          addedBy: "organizer" as const,
          dietary: m.dietary,
          allergies: m.allergies,
          sort: i,
        })),
      );
      if (status !== "pending") await applyStatus(tx, [id], status);
    });
    await publish(event.id, "guests");
    revalidateEvent(event.id);
    return { ok: true, message: "Gost je dodan.", data: { id, token } };
  });
}

export async function updateGuestAction(eventId: string, invitationId: string, payload: GuestPayload): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = guestPayloadSchema.safeParse(payload);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Preverite vnesene podatke.");
    if (!z.uuid().safeParse(invitationId).success) return fail("Gost ne obstaja.");
    const { members, status, ...data } = parsed.data;
    await db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(schema.invitations)
        .where(and(eq(schema.invitations.id, invitationId), eq(schema.invitations.eventId, event.id)))
        .for("update");
      if (!inv) throw new UserError("Gost ne obstaja več.");
      const groupId = await assertGroup(tx, event.id, data.groupId);
      await tx.update(schema.invitations).set({ ...data, groupId }).where(eq(schema.invitations.id, inv.id));

      const existing = await tx.select().from(schema.attendees).where(eq(schema.attendees.invitationId, inv.id));
      const keep = new Set<string>();
      for (const [i, m] of members.entries()) {
        const cur = m.id ? existing.find((e) => e.id === m.id) : undefined;
        if (m.id && !cur) throw new UserError("Seznam oseb je zastarel. Osvežite stran.");
        if (cur) {
          keep.add(cur.id);
          await tx
            .update(schema.attendees)
            .set({ name: m.name, isChild: m.isChild, dietary: m.dietary, allergies: m.allergies, sort: i, isPrimary: false })
            .where(eq(schema.attendees.id, cur.id));
        } else {
          const [row] = await tx
            .insert(schema.attendees)
            .values({
              invitationId: inv.id, eventId: event.id, name: m.name, isChild: m.isChild, addedBy: "organizer", sort: i,
              dietary: m.dietary, allergies: m.allergies,
              attending: inv.status === "yes" || inv.status === "maybe" ? true : inv.status === "no" ? false : null,
            })
            .returning({ id: schema.attendees.id });
          keep.add(row.id);
        }
      }
      const removed = existing.filter((e) => !keep.has(e.id)).map((e) => e.id);
      if (removed.length) await tx.delete(schema.attendees).where(inArray(schema.attendees.id, removed));
      // First person in the list is the primary contact.
      const ordered = await tx.select().from(schema.attendees).where(eq(schema.attendees.invitationId, inv.id)).orderBy(schema.attendees.sort);
      if (ordered[0]) await tx.update(schema.attendees).set({ isPrimary: true }).where(eq(schema.attendees.id, ordered[0].id));
      if (status !== inv.status) await applyStatus(tx, [inv.id], status);
    });
    await publish(event.id, "guests");
    revalidateEvent(event.id);
    return { ok: true, message: "Spremembe so shranjene." };
  });
}

/** Organizer sets attendance of a single person (e.g. one family member cannot come). */
export async function setAttendeeAttendingAction(eventId: string, attendeeId: string, attending: boolean): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(attendeeId).success) return fail("Oseba ne obstaja.");
    await db.transaction(async (tx) => {
      const [a] = await tx
        .update(schema.attendees)
        .set({ attending })
        .where(and(eq(schema.attendees.id, attendeeId), eq(schema.attendees.eventId, event.id)))
        .returning();
      if (!a) throw new UserError("Oseba ne obstaja.");
      if (!attending) await tx.delete(schema.seatAssignments).where(eq(schema.seatAssignments.attendeeId, a.id));
    });
    await publish(event.id, "guests");
    revalidateEvent(event.id);
    return { ok: true };
  });
}

export async function deleteGuestsAction(eventId: string, ids: string[]): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = idsSchema.safeParse(ids);
    if (!parsed.success) return fail("Izberite vsaj enega gosta.");
    const deleted = await db
      .delete(schema.invitations)
      .where(and(eq(schema.invitations.eventId, event.id), inArray(schema.invitations.id, parsed.data)))
      .returning({ id: schema.invitations.id });
    await publish(event.id, "guests");
    revalidateEvent(event.id);
    return { ok: true, message: deleted.length === 1 ? "Gost je odstranjen." : `Odstranjenih gostov: ${deleted.length}` };
  });
}

export async function setGuestsStatusAction(eventId: string, ids: string[], status: InvitationStatus): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = idsSchema.safeParse(ids);
    const st = z.enum(["pending", "yes", "no", "maybe"]).safeParse(status);
    if (!parsed.success || !st.success) return fail("Neveljavna zahteva.");
    await db.transaction(async (tx) => {
      const owned = await tx
        .select({ id: schema.invitations.id })
        .from(schema.invitations)
        .where(and(eq(schema.invitations.eventId, event.id), inArray(schema.invitations.id, parsed.data)));
      await applyStatus(tx, owned.map((o) => o.id), st.data);
    });
    await publish(event.id, "rsvp");
    revalidateEvent(event.id);
    return { ok: true, message: "Status je posodobljen." };
  });
}

export async function setGuestsGroupAction(eventId: string, ids: string[], groupId: string | null): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = idsSchema.safeParse(ids);
    if (!parsed.success) return fail("Izberite vsaj enega gosta.");
    const gid = await assertGroup(db, event.id, groupId && z.uuid().safeParse(groupId).success ? groupId : null);
    await db
      .update(schema.invitations)
      .set({ groupId: gid })
      .where(and(eq(schema.invitations.eventId, event.id), inArray(schema.invitations.id, parsed.data)));
    await publish(event.id, "guests");
    revalidateEvent(event.id);
    return { ok: true, message: gid ? "Skupina je dodeljena." : "Skupina je odstranjena." };
  });
}

export async function toggleVipAction(eventId: string, invitationId: string, isVip: boolean): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(invitationId).success) return fail("Gost ne obstaja.");
    await db
      .update(schema.invitations)
      .set({ isVip })
      .where(and(eq(schema.invitations.id, invitationId), eq(schema.invitations.eventId, event.id)));
    await publish(event.id, "guests");
    revalidateEvent(event.id);
    return { ok: true };
  });
}

export async function regenerateInvitationLinkAction(eventId: string, invitationId: string): Promise<ActionState<{ token: string }>> {
  return guarded<{ token: string }>(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(invitationId).success) return fail("Gost ne obstaja.");
    const token = generateToken();
    const updated = await db
      .update(schema.invitations)
      .set({ token, lastViewedAt: null })
      .where(and(eq(schema.invitations.id, invitationId), eq(schema.invitations.eventId, event.id)))
      .returning({ id: schema.invitations.id });
    if (!updated.length) return fail("Gost ne obstaja.");
    revalidateEvent(event.id);
    return { ok: true, message: "Ustvarjena je nova osebna povezava. Prejšnja ne deluje več.", data: { token } };
  });
}

const importRowSchema = z.object({
  name: requiredText(120),
  email: z.string().trim().max(200).optional().default(""),
  phone: z.string().trim().max(40).optional().default(""),
  group: z.string().trim().max(60).optional().default(""),
  members: z.array(z.string().trim().min(1).max(120)).max(20).optional().default([]),
  extra: z.number().int().min(0).max(20).optional().default(0),
});

export type ImportRow = z.input<typeof importRowSchema>;

export async function importGuestsAction(eventId: string, rows: ImportRow[]): Promise<ActionState<{ created: number; skipped: number }>> {
  return guarded<{ created: number; skipped: number }>(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!Array.isArray(rows) || rows.length === 0) return fail("Ni vrstic za uvoz.");
    if (rows.length > 1000) return fail("Naenkrat lahko uvozite največ 1000 gostov.");
    const emailOk = z.email();
    let created = 0;
    let skipped = 0;
    await db.transaction(async (tx) => {
      const groups = await tx.select().from(schema.guestGroups).where(eq(schema.guestGroups.eventId, event.id));
      const groupByName = new Map(groups.map((g) => [g.name.toLowerCase(), g.id]));
      const colors = ["pine", "clay", "ochre", "sky", "plum", "rose", "olive", "stone"];
      for (const raw of rows) {
        const r = importRowSchema.safeParse(raw);
        if (!r.success) {
          skipped++;
          continue;
        }
        let groupId: string | null = null;
        if (r.data.group) {
          const key = r.data.group.toLowerCase();
          groupId = groupByName.get(key) ?? null;
          if (!groupId) {
            const [g] = await tx
              .insert(schema.guestGroups)
              .values({ eventId: event.id, name: r.data.group, color: colors[groupByName.size % colors.length], sort: groupByName.size })
              .returning({ id: schema.guestGroups.id });
            groupId = g.id;
            groupByName.set(key, g.id);
          }
        }
        const id = randomUUID();
        await tx.insert(schema.invitations).values({
          id,
          eventId: event.id,
          token: generateToken(),
          name: r.data.name,
          email: r.data.email && emailOk.safeParse(r.data.email.toLowerCase()).success ? r.data.email.toLowerCase() : null,
          phone: r.data.phone || null,
          groupId,
          maxExtraGuests: event.allowPlusOnes ? r.data.extra : 0,
        });
        const people = [r.data.name, ...r.data.members];
        await tx.insert(schema.attendees).values(
          people.map((n, i) => ({ invitationId: id, eventId: event.id, name: n, isPrimary: i === 0, addedBy: "organizer" as const, sort: i })),
        );
        created++;
      }
    });
    await publish(event.id, "guests");
    revalidateEvent(event.id);
    return { ok: true, message: `Uvoženih gostov: ${created}${skipped ? `, preskočenih vrstic: ${skipped}` : ""}.`, data: { created, skipped } };
  });
}

/* ───────────── Groups ───────────── */

const groupSchema = z.object({
  name: requiredText(60),
  color: z.enum(["stone", "pine", "clay", "ochre", "sky", "plum", "rose", "olive"]),
});

export async function createGroupAction(eventId: string, input: { name: string; color: string }): Promise<ActionState<{ id: string }>> {
  return guarded<{ id: string }>(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = groupSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Neveljavna skupina.");
    const existing = await db
      .select({ id: schema.guestGroups.id })
      .from(schema.guestGroups)
      .where(and(eq(schema.guestGroups.eventId, event.id), dsql`lower(${schema.guestGroups.name}) = lower(${parsed.data.name})`));
    if (existing.length) return fail("Skupina s tem imenom že obstaja.");
    const [{ n }] = await db.select({ n: dsql<number>`count(*)`.mapWith(Number) }).from(schema.guestGroups).where(eq(schema.guestGroups.eventId, event.id));
    const [g] = await db.insert(schema.guestGroups).values({ ...parsed.data, eventId: event.id, sort: n }).returning({ id: schema.guestGroups.id });
    await publish(event.id, "guests");
    revalidateEvent(event.id);
    return { ok: true, data: { id: g.id } };
  });
}

export async function updateGroupAction(eventId: string, groupId: string, input: { name: string; color: string }): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = groupSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Neveljavna skupina.");
    if (!z.uuid().safeParse(groupId).success) return fail("Skupina ne obstaja.");
    try {
      await db
        .update(schema.guestGroups)
        .set(parsed.data)
        .where(and(eq(schema.guestGroups.id, groupId), eq(schema.guestGroups.eventId, event.id)));
    } catch {
      return fail("Skupina s tem imenom že obstaja.");
    }
    await publish(event.id, "guests");
    revalidateEvent(event.id);
    return { ok: true };
  });
}

export async function deleteGroupAction(eventId: string, groupId: string): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(groupId).success) return fail("Skupina ne obstaja.");
    await db.delete(schema.guestGroups).where(and(eq(schema.guestGroups.id, groupId), eq(schema.guestGroups.eventId, event.id)));
    await publish(event.id, "guests");
    revalidateEvent(event.id);
    return { ok: true, message: "Skupina je izbrisana. Gostje so ostali na seznamu." };
  });
}

/* ───────────── Reminders ───────────── */

/**
 * Sends RSVP reminders by e-mail to the selected unanswered invitations that have an address.
 * Reports exactly how many were sent; nothing is claimed when no provider is configured.
 */
export async function sendRemindersAction(eventId: string, ids: string[]): Promise<ActionState<{ sent: number; failed: number; skipped: number }>> {
  return guarded<{ sent: number; failed: number; skipped: number }>(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = idsSchema.safeParse(ids);
    if (!parsed.success) return fail("Izberite vsaj enega gosta.");
    const invs = await db
      .select()
      .from(schema.invitations)
      .where(and(eq(schema.invitations.eventId, event.id), inArray(schema.invitations.id, parsed.data)));
    const when = `${formatDateLong(event.date)}${event.startTime ? `, ${formatTimeRange(event.startTime, event.endTime)}` : ""}`;
    const summary = await deliver({
      eventId: event.id,
      kind: "rsvp_reminder",
      recipients: invs.map((i) => ({ invitationId: i.id, address: i.email, name: i.name })),
      build: (r) => {
        const inv = invs.find((i) => i.id === r.invitationId)!;
        const { html, text } = renderEmail({
          heading: `Vabilo: ${event.title}`,
          paragraphs: [
            `Pozdravljeni, ${inv.name}.`,
            `Vljudno vabljeni na dogodek »${event.title}« (${when}${event.locationName ? `, ${event.locationName}` : ""}).`,
            event.rsvpDeadline ? `Prosimo, potrdite udeležbo do ${formatDateLong(event.rsvpDeadline)}.` : "Prosimo, sporočite, ali se boste udeležili.",
          ],
          cta: { label: "Odgovori na vabilo", url: `${appUrl()}/v/${inv.token}` },
          footer: `Organizator: ${event.organizerName}`,
        });
        return { subject: `Vabilo: ${event.title}`, html, text, replyTo: event.organizerEmail };
      },
    });
    if (!summary.configured) return fail("Pošiljanje e-pošte ni nastavljeno. Povezave delite ročno (kopiraj, WhatsApp, SMS).");
    const sentIds = (
      await db
        .select({ id: schema.notificationDeliveries.invitationId })
        .from(schema.notificationDeliveries)
        .where(
          and(
            eq(schema.notificationDeliveries.eventId, event.id),
            eq(schema.notificationDeliveries.kind, "rsvp_reminder"),
            eq(schema.notificationDeliveries.status, "sent"),
            isNotNull(schema.notificationDeliveries.invitationId),
            dsql`${schema.notificationDeliveries.createdAt} > now() - interval '5 minutes'`,
          ),
        )
    )
      .map((r) => r.id!)
      .filter((id) => parsed.data.includes(id));
    if (sentIds.length) await db.update(schema.invitations).set({ reminderSentAt: new Date() }).where(inArray(schema.invitations.id, sentIds));
    revalidateEvent(event.id);
    const parts = [`Poslanih: ${summary.sent}`];
    if (summary.skipped) parts.push(`brez e-naslova: ${summary.skipped}`);
    if (summary.failed) parts.push(`neuspešnih: ${summary.failed}`);
    return { ok: true, message: parts.join(", ") + ".", data: summary };
  });
}

/** Marks invitations as reminded when the organizer shared the link manually. */
export async function markRemindedAction(eventId: string, ids: string[]): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = idsSchema.safeParse(ids);
    if (!parsed.success) return fail("Neveljavna zahteva.");
    await db
      .update(schema.invitations)
      .set({ reminderSentAt: new Date() })
      .where(and(eq(schema.invitations.eventId, event.id), inArray(schema.invitations.id, parsed.data)));
    revalidateEvent(event.id);
    return { ok: true };
  });
}
