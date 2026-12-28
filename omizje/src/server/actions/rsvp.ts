"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql as dsql } from "drizzle-orm";
import { z } from "zod";
import { db, schema, type Tx } from "@/lib/db";
import { fail, type ActionState } from "@/lib/action";
import { dietaryValues, optionalEmail, optionalPhone, optionalText, requiredText } from "@/lib/validation";
import { generateToken } from "@/lib/tokens";
import { limitByIp, rateLimit } from "@/lib/rate-limit";
import { todayIso } from "@/lib/format";
import { publish } from "@/lib/realtime";
import { appUrl, isSecureDeployment } from "@/lib/env";
import { getEventByPublicToken, getInvitationByToken } from "@/server/access";
import { rsvpLockedReason } from "@/server/guest";
import { UserError, guarded } from "@/server/guard";
import { emailConfigured, renderEmail, sendEmail } from "@/server/notifications/email";
import { STATUS_META } from "@/lib/constants";
import type { Event, Invitation } from "@/lib/db/schema";


const MAX_CHILDREN = 10;

const personSchema = z.object({
  id: z.uuid().optional().nullable(),
  name: requiredText(120),
  isChild: z.boolean(),
  attending: z.boolean(),
  dietary: z.array(z.enum(dietaryValues)).max(dietaryValues.length),
  allergies: optionalText(300),
});

const rsvpSchema = z.object({
  status: z.enum(["yes", "no", "maybe"]),
  people: z.array(personSchema).max(40),
  message: optionalText(1000),
});

export type RsvpPayload = z.input<typeof rsvpSchema>;

/**
 * Applies a guest's response inside a transaction. The event row is locked so concurrent
 * confirmations cannot exceed the capacity.
 */
async function applyRsvp(tx: Tx, event: Event, invitation: Invitation, input: z.output<typeof rsvpSchema>) {
  await tx.execute(dsql`select id from ${schema.events} where id = ${event.id} for update`);
  const existing = await tx.select().from(schema.attendees).where(eq(schema.attendees.invitationId, invitation.id));
  const byId = new Map(existing.map((a) => [a.id, a]));
  const declining = input.status === "no";

  const kept: string[] = [];
  let addedAdults = 0;
  let addedChildren = 0;
  for (const p of input.people) {
    const current = p.id ? byId.get(p.id) : undefined;
    if (p.id && !current) throw new UserError("Seznam oseb je zastarel. Osvežite stran in poskusite znova.");
    const dietary = event.collectDietary ? p.dietary : current?.dietary ?? [];
    const allergies = event.collectDietary ? p.allergies : current?.allergies ?? null;
    if (current) {
      kept.push(current.id);
      const isGuestAdded = current.addedBy === "guest";
      if (isGuestAdded) {
        if (current.isChild) addedChildren++;
        else addedAdults++;
      }
      await tx
        .update(schema.attendees)
        .set({
          attending: declining ? false : p.attending,
          dietary,
          allergies,
          // Guests may correct names of companions they added themselves, not organizer-entered ones.
          ...(isGuestAdded ? { name: p.name, isChild: event.allowChildren ? p.isChild : false } : {}),
        })
        .where(eq(schema.attendees.id, current.id));
    } else {
      if (declining) continue;
      const isChild = p.isChild && event.allowChildren;
      if (isChild) addedChildren++;
      else addedAdults++;
      const [row] = await tx
        .insert(schema.attendees)
        .values({
          invitationId: invitation.id,
          eventId: event.id,
          name: p.name,
          isChild,
          addedBy: "guest",
          attending: p.attending,
          dietary,
          allergies,
          sort: 100 + kept.length,
        })
        .returning({ id: schema.attendees.id });
      kept.push(row.id);
    }
  }

  const adultAllowance = event.allowPlusOnes ? invitation.maxExtraGuests : 0;
  if (addedAdults > adultAllowance) {
    throw new UserError(
      adultAllowance === 0 ? "To vabilo ne omogoča dodatnih spremljevalcev." : `Dodate lahko največ ${adultAllowance} spremljevalce.`,
    );
  }
  if (addedChildren > (event.allowChildren ? MAX_CHILDREN : 0)) throw new UserError("Prijava otrok za ta dogodek ni mogoča.");

  // Guest-added companions that were removed from the form are deleted; declining removes all of them.
  const removable = existing.filter((a) => a.addedBy === "guest" && (declining || !kept.includes(a.id))).map((a) => a.id);
  if (removable.length) await tx.delete(schema.attendees).where(inArray(schema.attendees.id, removable));
  // Organizer-entered people that the form did not mention keep their row but are marked as not attending.
  const untouched = existing.filter((a) => a.addedBy === "organizer" && !kept.includes(a.id)).map((a) => a.id);
  if (untouched.length) await tx.update(schema.attendees).set({ attending: false }).where(inArray(schema.attendees.id, untouched));

  const after = await tx.select().from(schema.attendees).where(eq(schema.attendees.invitationId, invitation.id));
  const comingHere = after.filter((a) => a.attending !== false).length;
  if (input.status === "yes" && comingHere === 0) throw new UserError("Označite vsaj eno osebo, ki pride.");

  if (event.capacity && input.status === "yes") {
    const [{ n }] = await tx
      .select({ n: dsql<number>`count(*)`.mapWith(Number) })
      .from(schema.attendees)
      .innerJoin(schema.invitations, eq(schema.invitations.id, schema.attendees.invitationId))
      .where(
        and(
          eq(schema.attendees.eventId, event.id),
          eq(schema.invitations.status, "yes"),
          dsql`${schema.attendees.attending} is distinct from false`,
          dsql`${schema.invitations.id} <> ${invitation.id}`,
        ),
      );
    if (n + comingHere > event.capacity) {
      const left = Math.max(0, event.capacity - n);
      throw new UserError(left === 0 ? "Žal je dogodek že zapolnjen." : `Na voljo je le še ${left} prostih mest.`);
    }
  }

  await tx
    .update(schema.invitations)
    .set({ status: input.status, respondedAt: new Date(), guestMessage: input.message })
    .where(eq(schema.invitations.id, invitation.id));

  // Keep downstream data consistent: people who are not coming lose their seat,
  // and a declined invitation releases its "who brings what" claims.
  const notComing = after.filter((a) => a.attending === false || declining).map((a) => a.id);
  if (notComing.length) await tx.delete(schema.seatAssignments).where(inArray(schema.seatAssignments.attendeeId, notComing));
  let releasedClaims = 0;
  if (declining) {
    const released = await tx
      .delete(schema.contributionClaims)
      .where(eq(schema.contributionClaims.invitationId, invitation.id))
      .returning({ id: schema.contributionClaims.id });
    releasedClaims = released.length;
  }
  return { coming: declining ? 0 : comingHere, releasedClaims };
}

async function notifyOrganizer(event: Event, invitationName: string, status: "yes" | "no" | "maybe", coming: number) {
  if (!emailConfigured()) return;
  const [owner] = await db.select().from(schema.users).where(eq(schema.users.id, event.ownerId));
  if (!owner?.emailOnRsvp) return;
  const { html, text } = renderEmail({
    heading: `${invitationName}: ${STATUS_META[status].label.toLowerCase()}`,
    paragraphs: [
      `Nov odgovor za dogodek »${event.title}«.`,
      status === "no" ? `${invitationName} se dogodka ne bo udeležil(a).` : `Število oseb: ${coming}.`,
    ],
    cta: { label: "Odpri seznam gostov", url: `${appUrl()}/dogodki/${event.id}/gostje` },
    footer: "Obvestila o odgovorih lahko izklopite v nastavitvah računa.",
  });
  try {
    await sendEmail({ to: owner.email, subject: `Odgovor na vabilo – ${event.title}`, html, text });
  } catch (err) {
    console.error("[rsvp-notify]", err);
  }
}

export async function submitRsvpAction(token: string, payload: RsvpPayload): Promise<ActionState<{ status: string; releasedClaims: number }>> {
  return guarded<{ status: string; releasedClaims: number }>(async () => {
    const ctx = await getInvitationByToken(token);
    if (!ctx) return fail("Vabilo ne obstaja več.");
    if (!rateLimit(`rsvp:${ctx.invitation.id}`, 30, 10 * 60_000).ok) return fail("Preveč sprememb v kratkem času. Počakajte trenutek.");
    const locked = rsvpLockedReason(ctx.event);
    if (locked) return fail(locked);
    const parsed = rsvpSchema.safeParse(payload);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Preverite vnesene podatke.");

    const result = await db.transaction((tx) => applyRsvp(tx, ctx.event, ctx.invitation, parsed.data));
    await publish(ctx.event.id, "rsvp");
    revalidatePath(`/v/${token}`);
    void notifyOrganizer(ctx.event, ctx.invitation.name, parsed.data.status, result.coming);
    return { ok: true, data: { status: parsed.data.status, releasedClaims: result.releasedClaims } };
  });
}

const openRegisterSchema = z.object({
  name: requiredText(120, 2),
  email: optionalEmail,
  phone: optionalPhone,
  rsvp: rsvpSchema,
});

export type OpenRegisterPayload = z.input<typeof openRegisterSchema>;

export async function openRegisterAction(publicToken: string, payload: OpenRegisterPayload): Promise<ActionState<{ token: string }>> {
  return guarded<{ token: string }>(async () => {
    const limit = await limitByIp("open-register", 20, 60 * 60_000);
    if (!limit.ok) return fail("Preveč prijav s te naprave. Poskusite znova pozneje.");
    const event = await getEventByPublicToken(publicToken);
    if (!event || !event.openRegistration) return fail("Prijava s to povezavo ni mogoča.");
    const locked = rsvpLockedReason(event);
    if (locked) return fail(locked);
    const parsed = openRegisterSchema.safeParse(payload);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Preverite vnesene podatke.");
    const { name, email, phone, rsvp } = parsed.data;

    const token = generateToken();
    const invitationId = randomUUID();
    await db.transaction(async (tx) => {
      const [invitation] = await tx
        .insert(schema.invitations)
        .values({
          id: invitationId,
          eventId: event.id,
          token,
          name,
          email,
          phone,
          source: "open_link",
          maxExtraGuests: event.allowPlusOnes ? event.defaultPlusOnes : 0,
        })
        .returning();
      // The registrant is the primary person; the first entry of the form describes them.
      const [primary, ...others] = rsvp.people;
      await tx.insert(schema.attendees).values({
        invitationId,
        eventId: event.id,
        name,
        isPrimary: true,
        addedBy: "organizer",
        attending: rsvp.status === "no" ? false : (primary?.attending ?? true),
        dietary: event.collectDietary ? primary?.dietary ?? [] : [],
        allergies: event.collectDietary ? primary?.allergies ?? null : null,
      });
      const [created] = await tx.select().from(schema.attendees).where(eq(schema.attendees.invitationId, invitationId));
      await applyRsvp(tx, event, invitation, {
        ...rsvp,
        people: [{ ...(primary ?? { isChild: false, attending: true, dietary: [], allergies: null }), id: created.id, name }, ...others.map((o) => ({ ...o, id: null }))],
      });
    });
    const jar = await cookies();
    jar.set(`omizje_inv_${event.id.slice(0, 8)}`, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecureDeployment(),
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    await publish(event.id, "rsvp");
    void notifyOrganizer(event, name, rsvp.status, rsvp.people.filter((p) => p.attending).length);
    return { ok: true, data: { token } };
  });
}

/** Guest claims a contribution item. Row-locks the item so slots can never be overbooked. */
export async function claimItemAction(token: string, itemId: string, note: string): Promise<ActionState> {
  return guarded(async () => {
    const ctx = await getInvitationByToken(token);
    if (!ctx) return fail("Vabilo ne obstaja več.");
    if (!ctx.event.showContributions) return fail("Seznam prispevkov ni na voljo.");
    if (ctx.event.cancelledAt) return fail("Dogodek je odpovedan.");
    if (ctx.invitation.status === "no" || ctx.invitation.status === "pending") return fail("Najprej potrdite udeležbo.");
    if (!z.uuid().safeParse(itemId).success) return fail("Postavka ne obstaja.");
    const cleanNote = note.trim().slice(0, 200) || null;

    await db.transaction(async (tx) => {
      const [item] = await tx
        .select()
        .from(schema.contributionItems)
        .where(and(eq(schema.contributionItems.id, itemId), eq(schema.contributionItems.eventId, ctx.event.id)))
        .for("update");
      if (!item) throw new UserError("Postavka ne obstaja več.");
      if (item.deadline && todayIso() > item.deadline) throw new UserError("Rok za izbiro te postavke je potekel.");
      const claims = await tx.select().from(schema.contributionClaims).where(eq(schema.contributionClaims.itemId, item.id));
      if (claims.some((c) => c.invitationId === ctx.invitation.id)) throw new UserError("To postavko ste že izbrali.");
      if (claims.length >= item.slots) throw new UserError("To postavko je medtem že nekdo prevzel.");
      await tx.insert(schema.contributionClaims).values({ itemId: item.id, eventId: ctx.event.id, invitationId: ctx.invitation.id, note: cleanNote });
    });
    await publish(ctx.event.id, "contributions");
    revalidatePath(`/v/${token}`);
    return { ok: true, message: "Hvala! Zabeležili smo, kaj prinesete." };
  });
}

export async function unclaimItemAction(token: string, itemId: string): Promise<ActionState> {
  return guarded(async () => {
    const ctx = await getInvitationByToken(token);
    if (!ctx) return fail("Vabilo ne obstaja več.");
    if (!z.uuid().safeParse(itemId).success) return fail("Postavka ne obstaja.");
    await db
      .delete(schema.contributionClaims)
      .where(
        and(
          eq(schema.contributionClaims.itemId, itemId),
          eq(schema.contributionClaims.invitationId, ctx.invitation.id),
          eq(schema.contributionClaims.eventId, ctx.event.id),
        ),
      );
    await publish(ctx.event.id, "contributions");
    revalidatePath(`/v/${token}`);
    return { ok: true, message: "Izbira je preklicana." };
  });
}
