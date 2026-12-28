"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { fail, fdBool, fdString, zodFail, type ActionState } from "@/lib/action";
import { eventSchema, isoDate, requiredText, visibilitySchema } from "@/lib/validation";
import { generateToken } from "@/lib/tokens";
import { getCurrentUser } from "@/lib/auth/session";
import { publish } from "@/lib/realtime";
import { assertOwnedEvent } from "@/server/access";
import { guarded } from "@/server/guard";
import { deleteEventFiles } from "@/server/media";
import { z } from "zod";

function readEventForm(fd: FormData) {
  return eventSchema.safeParse({
    title: fdString(fd, "title"),
    type: fdString(fd, "type") || "party",
    customTypeLabel: fdString(fd, "customTypeLabel"),
    date: fdString(fd, "date"),
    startTime: fdString(fd, "startTime"),
    endTime: fdString(fd, "endTime"),
    locationName: fdString(fd, "locationName"),
    address: fdString(fd, "address"),
    description: fdString(fd, "description"),
    organizerName: fdString(fd, "organizerName"),
    organizerPhone: fdString(fd, "organizerPhone"),
    organizerEmail: fdString(fd, "organizerEmail"),
    rsvpDeadline: fdString(fd, "rsvpDeadline"),
    capacity: fdString(fd, "capacity"),
    allowPlusOnes: fdBool(fd, "allowPlusOnes"),
    defaultPlusOnes: fdString(fd, "defaultPlusOnes") || "1",
    allowChildren: fdBool(fd, "allowChildren"),
    collectDietary: fdBool(fd, "collectDietary"),
    openRegistration: fdBool(fd, "openRegistration"),
    coverMediaId: fdString(fd, "coverMediaId"),
  });
}

async function claimCover(mediaId: string | null, userId: string, eventId: string) {
  if (!mediaId) return null;
  // Only media uploaded by this organizer (and not yet attached elsewhere) can become a cover.
  const [m] = await db
    .select()
    .from(schema.media)
    .where(and(eq(schema.media.id, mediaId), eq(schema.media.ownerUserId, userId), eq(schema.media.kind, "cover")))
    .limit(1);
  if (!m || (m.eventId && m.eventId !== eventId)) return null;
  if (!m.eventId) await db.update(schema.media).set({ eventId }).where(eq(schema.media.id, m.id));
  return m.id;
}

export async function createEventAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return fail("Prijava je potekla. Prijavite se znova.");
  const parsed = readEventForm(fd);
  if (!parsed.success) return zodFail(parsed.error);
  const { coverMediaId, ...data } = parsed.data;
  const id = randomUUID();
  await db.insert(schema.events).values({ id, ownerId: user.id, publicToken: generateToken(), ...data });
  const cover = await claimCover(coverMediaId, user.id, id);
  if (cover) await db.update(schema.events).set({ coverMediaId: cover }).where(eq(schema.events.id, id));
  revalidatePath("/", "layout");
  redirect(`/dogodki/${id}?novo=1`);
}

export async function updateEventAction(eventId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  return guarded(async () => {
    const { user, event } = await assertOwnedEvent(eventId);
    const parsed = readEventForm(fd);
    if (!parsed.success) return zodFail(parsed.error);
    const { coverMediaId, ...data } = parsed.data;
    let cover: string | null = event.coverMediaId;
    if (coverMediaId !== event.coverMediaId) cover = await claimCover(coverMediaId, user.id, event.id);
    await db.update(schema.events).set({ ...data, coverMediaId: cover }).where(eq(schema.events.id, event.id));
    await publish(event.id, "event");
    revalidatePath(`/dogodki/${event.id}`, "layout");
    revalidatePath("/pregled");
    return { ok: true, message: "Spremembe so shranjene." };
  });
}

export async function updateVisibilityAction(eventId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = visibilitySchema.safeParse({
      guestListVisibility: fdString(fd, "guestListVisibility"),
      showContributions: fdBool(fd, "showContributions"),
      showClaimerNames: fdBool(fd, "showClaimerNames"),
      seatingVisibility: fdString(fd, "seatingVisibility"),
      showGallery: fdBool(fd, "showGallery"),
      guestsCanUpload: fdBool(fd, "guestsCanUpload"),
    });
    if (!parsed.success) return zodFail(parsed.error);
    await db.update(schema.events).set(parsed.data).where(eq(schema.events.id, event.id));
    await publish(event.id, "event");
    revalidatePath(`/dogodki/${event.id}`, "layout");
    return { ok: true, message: "Nastavitve vidnosti so shranjene." };
  });
}

/** Toggles a single visibility flag (used by inline switches on section pages). */
export async function setEventFlagAction(
  eventId: string,
  flag: "openRegistration" | "showContributions" | "showClaimerNames" | "showGallery" | "guestsCanUpload",
  value: boolean,
): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!["openRegistration", "showContributions", "showClaimerNames", "showGallery", "guestsCanUpload"].includes(flag)) return fail("Neveljavna nastavitev.");
    await db.update(schema.events).set({ [flag]: value === true }).where(eq(schema.events.id, event.id));
    await publish(event.id, "event");
    revalidatePath(`/dogodki/${event.id}`, "layout");
    return { ok: true };
  });
}

export async function setSeatingVisibilityAction(eventId: string, value: "hidden" | "own" | "full"): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const v = z.enum(["hidden", "own", "full"]).parse(value);
    await db.update(schema.events).set({ seatingVisibility: v }).where(eq(schema.events.id, event.id));
    await publish(event.id, "seating");
    revalidatePath(`/dogodki/${event.id}`, "layout");
    return { ok: true, message: v === "hidden" ? "Sedežni red je skrit pred gosti." : "Sedežni red je objavljen gostom." };
  });
}

export async function setCancelledAction(eventId: string, cancelled: boolean): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    await db.update(schema.events).set({ cancelledAt: cancelled ? new Date() : null }).where(eq(schema.events.id, event.id));
    await publish(event.id, "event");
    revalidatePath("/", "layout");
    return { ok: true, message: cancelled ? "Dogodek je označen kot odpovedan." : "Dogodek je znova aktiven." };
  });
}

export async function regeneratePublicLinkAction(eventId: string): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    await db.update(schema.events).set({ publicToken: generateToken() }).where(eq(schema.events.id, event.id));
    revalidatePath(`/dogodki/${event.id}`, "layout");
    return { ok: true, message: "Ustvarjena je nova skupna povezava. Stara ne deluje več." };
  });
}

export async function deleteEventAction(eventId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (fdString(fd, "confirm").trim() !== event.title.trim()) {
      return fail("Za potrditev vnesite natančen naziv dogodka.", { confirm: ["Naziv se ne ujema."] });
    }
    await deleteEventFiles(event.id);
    await db.update(schema.events).set({ coverMediaId: null }).where(eq(schema.events.id, event.id));
    await db.delete(schema.events).where(eq(schema.events.id, event.id));
    return { ok: true };
  });
  if (result?.ok) {
    revalidatePath("/", "layout");
    redirect("/dogodki");
  }
  return result;
}

export async function duplicateEventAction(eventId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const result = await guarded<string>(async () => {
    const { user, event } = await assertOwnedEvent(eventId);
    const parsed = z
      .object({ title: requiredText(120, 2), date: isoDate })
      .safeParse({ title: fdString(fd, "title"), date: fdString(fd, "date") });
    if (!parsed.success) return zodFail(parsed.error);
    const include = {
      guests: fdBool(fd, "guests"),
      contributions: fdBool(fd, "contributions"),
      seating: fdBool(fd, "seating"),
      budget: fdBool(fd, "budget"),
    };
    const newId = randomUUID();

    await db.transaction(async (tx) => {
      const { id: _id, publicToken: _pt, createdAt: _c, updatedAt: _u, cancelledAt: _x, coverMediaId: _cover, ...rest } = event;
      await tx.insert(schema.events).values({
        ...rest,
        id: newId,
        ownerId: user.id,
        title: parsed.data.title,
        date: parsed.data.date,
        rsvpDeadline: rest.rsvpDeadline && rest.rsvpDeadline <= parsed.data.date ? rest.rsvpDeadline : null,
        publicToken: generateToken(),
        budgetCents: include.budget ? rest.budgetCents : null,
      });

      const groupMap = new Map<string, string>();
      const attendeeMap = new Map<string, string>();
      if (include.guests) {
        const groups = await tx.select().from(schema.guestGroups).where(eq(schema.guestGroups.eventId, event.id));
        for (const g of groups) {
          const gid = randomUUID();
          groupMap.set(g.id, gid);
          await tx.insert(schema.guestGroups).values({ id: gid, eventId: newId, name: g.name, color: g.color, sort: g.sort });
        }
        const invs = await tx.select().from(schema.invitations).where(eq(schema.invitations.eventId, event.id));
        const people = invs.length
          ? await tx.select().from(schema.attendees).where(eq(schema.attendees.eventId, event.id))
          : [];
        for (const inv of invs) {
          const iid = randomUUID();
          await tx.insert(schema.invitations).values({
            id: iid,
            eventId: newId,
            token: generateToken(),
            name: inv.name,
            email: inv.email,
            phone: inv.phone,
            groupId: inv.groupId ? groupMap.get(inv.groupId) ?? null : null,
            isVip: inv.isVip,
            privateNote: inv.privateNote,
            maxExtraGuests: inv.maxExtraGuests,
            status: "pending",
            source: "organizer",
          });
          // Keep organizer-added household members; guest-added companions must answer again.
          for (const p of people.filter((p) => p.invitationId === inv.id && p.addedBy === "organizer")) {
            const aid = randomUUID();
            attendeeMap.set(p.id, aid);
            await tx.insert(schema.attendees).values({
              id: aid, invitationId: iid, eventId: newId, name: p.name, isPrimary: p.isPrimary, isChild: p.isChild,
              addedBy: "organizer", attending: null, dietary: p.dietary, allergies: p.allergies, sort: p.sort,
            });
          }
        }
      }

      if (include.contributions) {
        const items = await tx.select().from(schema.contributionItems).where(eq(schema.contributionItems.eventId, event.id));
        for (const it of items) {
          await tx.insert(schema.contributionItems).values({
            eventId: newId, category: it.category, name: it.name, description: it.description, quantityLabel: it.quantityLabel,
            slots: it.slots, instructions: it.instructions, sort: it.sort, deadline: null,
          });
        }
      }

      if (include.budget) {
        const ex = await tx.select().from(schema.expenses).where(eq(schema.expenses.eventId, event.id));
        for (const e of ex) {
          await tx.insert(schema.expenses).values({
            eventId: newId, title: e.title, category: e.category, amountCents: e.amountCents, paid: false, paidBy: null, note: e.note,
          });
        }
      }

      if (include.seating) {
        const [plan] = await tx.select().from(schema.seatingPlans).where(eq(schema.seatingPlans.eventId, event.id));
        if (plan) {
          const newPlanId = randomUUID();
          await tx.insert(schema.seatingPlans).values({
            id: newPlanId, eventId: newId, roomWidth: plan.roomWidth, roomHeight: plan.roomHeight, gridSize: plan.gridSize,
            snapToGrid: plan.snapToGrid, showGrid: plan.showGrid,
          });
          const objects = await tx.select().from(schema.planObjects).where(eq(schema.planObjects.planId, plan.id));
          const seats = objects.length ? await tx.select().from(schema.planSeats).where(eq(schema.planSeats.planId, plan.id)) : [];
          const objMap = new Map<string, string>();
          for (const o of objects) {
            const oid = randomUUID();
            objMap.set(o.id, oid);
            const { id: _oid, planId: _p, createdAt: _oc, updatedAt: _ou, ...orest } = o;
            await tx.insert(schema.planObjects).values({ ...orest, id: oid, planId: newPlanId });
          }
          if (seats.length) {
            await tx.insert(schema.planSeats).values(
              seats.map(({ id: _sid, planId: _sp, objectId, ...srest }) => ({ ...srest, id: randomUUID(), planId: newPlanId, objectId: objMap.get(objectId)! })),
            );
          }
          if (include.guests) {
            const rules = await tx.select().from(schema.seatingRules).where(eq(schema.seatingRules.planId, plan.id));
            for (const r of rules) {
              const a = attendeeMap.get(r.attendeeId);
              const b = r.otherAttendeeId ? attendeeMap.get(r.otherAttendeeId) : null;
              const t = r.tableId ? objMap.get(r.tableId) : null;
              if (!a || (r.otherAttendeeId && !b) || (r.tableId && !t)) continue;
              await tx.insert(schema.seatingRules).values({ id: randomUUID(), planId: newPlanId, kind: r.kind, attendeeId: a, otherAttendeeId: b ?? null, tableId: t ?? null });
            }
          }
        }
      }
    });
    return { ok: true, data: newId };
  });
  if (result?.ok) {
    revalidatePath("/", "layout");
    redirect(`/dogodki/${result.data}?kopija=1`);
  }
  return result;
}

/** Removes a cover image from an event. */
export async function removeCoverAction(eventId: string): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    await db.update(schema.events).set({ coverMediaId: null }).where(eq(schema.events.id, event.id));
    revalidatePath(`/dogodki/${event.id}`, "layout");
    return { ok: true };
  });
}
