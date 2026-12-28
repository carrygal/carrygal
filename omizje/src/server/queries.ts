import "server-only";
import { and, asc, count, desc, eq, inArray, sql as dsql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { tableDisplayName } from "@/lib/seating/geometry";

export type EventStats = {
  invitations: number;
  yes: number;
  no: number;
  maybe: number;
  pending: number;
  attendeesYes: number;
  attendeesMaybe: number;
  childrenYes: number;
  vipYes: number;
};

const emptyStats = (): EventStats => ({
  invitations: 0, yes: 0, no: 0, maybe: 0, pending: 0, attendeesYes: 0, attendeesMaybe: 0, childrenYes: 0, vipYes: 0,
});

/** RSVP statistics for one or many events, computed from live data. */
export async function getEventStats(eventIds: string[]) {
  const result = new Map<string, EventStats>();
  for (const id of eventIds) result.set(id, emptyStats());
  if (eventIds.length === 0) return result;

  const inv = await db
    .select({
      eventId: schema.invitations.eventId,
      status: schema.invitations.status,
      n: count(),
    })
    .from(schema.invitations)
    .where(inArray(schema.invitations.eventId, eventIds))
    .groupBy(schema.invitations.eventId, schema.invitations.status);
  for (const row of inv) {
    const s = result.get(row.eventId)!;
    s[row.status] += row.n;
    s.invitations += row.n;
  }

  const att = await db
    .select({
      eventId: schema.attendees.eventId,
      status: schema.invitations.status,
      n: count(),
      children: dsql<number>`count(*) filter (where ${schema.attendees.isChild})`.mapWith(Number),
      vip: dsql<number>`count(*) filter (where ${schema.invitations.isVip})`.mapWith(Number),
    })
    .from(schema.attendees)
    .innerJoin(schema.invitations, eq(schema.invitations.id, schema.attendees.invitationId))
    .where(
      and(
        inArray(schema.attendees.eventId, eventIds),
        inArray(schema.invitations.status, ["yes", "maybe"]),
        dsql`${schema.attendees.attending} is distinct from false`,
      ),
    )
    .groupBy(schema.attendees.eventId, schema.invitations.status);
  for (const row of att) {
    const s = result.get(row.eventId)!;
    if (row.status === "yes") {
      s.attendeesYes += row.n;
      s.childrenYes += row.children;
      s.vipYes += row.vip;
    } else s.attendeesMaybe += row.n;
  }
  return result;
}

export type ContributionSummary = { items: number; slots: number; claimed: number; openItems: number };

export async function getContributionSummaries(eventIds: string[]) {
  const map = new Map<string, ContributionSummary>();
  for (const id of eventIds) map.set(id, { items: 0, slots: 0, claimed: 0, openItems: 0 });
  if (!eventIds.length) return map;
  const rows = await db
    .select({
      eventId: schema.contributionItems.eventId,
      slots: schema.contributionItems.slots,
      claimed: dsql<number>`(select count(*) from ${schema.contributionClaims} c where c.item_id = ${schema.contributionItems.id})`.mapWith(Number),
    })
    .from(schema.contributionItems)
    .where(inArray(schema.contributionItems.eventId, eventIds));
  for (const r of rows) {
    const s = map.get(r.eventId)!;
    s.items++;
    s.slots += r.slots;
    s.claimed += Math.min(r.claimed, r.slots);
    if (r.claimed < r.slots) s.openItems++;
  }
  return map;
}

export async function getSeatingSummaries(eventIds: string[]) {
  const map = new Map<string, { seats: number; assigned: number; tables: number }>();
  for (const id of eventIds) map.set(id, { seats: 0, assigned: 0, tables: 0 });
  if (!eventIds.length) return map;
  const rows = await db
    .select({
      eventId: schema.seatingPlans.eventId,
      seats: dsql<number>`(select count(*) from ${schema.planSeats} s where s.plan_id = ${schema.seatingPlans.id} and s.status <> 'unavailable')`.mapWith(Number),
      assigned: dsql<number>`(select count(*) from ${schema.seatAssignments} a where a.plan_id = ${schema.seatingPlans.id})`.mapWith(Number),
      tables: dsql<number>`(select count(*) from ${schema.planObjects} o where o.plan_id = ${schema.seatingPlans.id} and o.kind = 'table')`.mapWith(Number),
    })
    .from(schema.seatingPlans)
    .where(inArray(schema.seatingPlans.eventId, eventIds));
  for (const r of rows) map.set(r.eventId, { seats: r.seats, assigned: r.assigned, tables: r.tables });
  return map;
}

export async function listEventsForUser(userId: string) {
  return db.select().from(schema.events).where(eq(schema.events.ownerId, userId)).orderBy(asc(schema.events.date), asc(schema.events.startTime));
}

export async function getGroups(eventId: string) {
  return db.select().from(schema.guestGroups).where(eq(schema.guestGroups.eventId, eventId)).orderBy(asc(schema.guestGroups.sort), asc(schema.guestGroups.name));
}

export type GuestRow = Awaited<ReturnType<typeof getGuestList>>[number];

/** Full guest list with household members, for the organizer only. */
export async function getGuestList(eventId: string) {
  const invs = await db
    .select()
    .from(schema.invitations)
    .where(eq(schema.invitations.eventId, eventId))
    .orderBy(desc(schema.invitations.isVip), asc(schema.invitations.name));
  const people = await db
    .select()
    .from(schema.attendees)
    .where(eq(schema.attendees.eventId, eventId))
    .orderBy(desc(schema.attendees.isPrimary), asc(schema.attendees.sort), asc(schema.attendees.createdAt));
  const claims = await db
    .select({ invitationId: schema.contributionClaims.invitationId, item: schema.contributionItems.name })
    .from(schema.contributionClaims)
    .innerJoin(schema.contributionItems, eq(schema.contributionItems.id, schema.contributionClaims.itemId))
    .where(eq(schema.contributionClaims.eventId, eventId));
  const seats = await db
    .select({
      attendeeId: schema.seatAssignments.attendeeId,
      seatNumber: schema.planSeats.number,
      tableLabel: schema.planObjects.label,
      tableNumber: schema.planObjects.number,
    })
    .from(schema.seatAssignments)
    .innerJoin(schema.planSeats, eq(schema.planSeats.id, schema.seatAssignments.seatId))
    .innerJoin(schema.planObjects, eq(schema.planObjects.id, schema.planSeats.objectId))
    .where(eq(schema.seatAssignments.eventId, eventId));
  const seatBy = new Map(
    seats.map((s) => [s.attendeeId, { seatNumber: s.seatNumber, tableName: tableDisplayName({ label: s.tableLabel ?? "", number: s.tableNumber }) }]),
  );
  const byInv = new Map<string, (typeof people)[number][]>();
  for (const p of people) {
    const arr = byInv.get(p.invitationId) ?? [];
    arr.push(p);
    byInv.set(p.invitationId, arr);
  }
  const claimsBy = new Map<string, string[]>();
  for (const c of claims) {
    if (!c.invitationId) continue;
    const arr = claimsBy.get(c.invitationId) ?? [];
    arr.push(c.item);
    claimsBy.set(c.invitationId, arr);
  }
  return invs.map((inv) => ({
    ...inv,
    attendees: (byInv.get(inv.id) ?? []).map((a) => ({ ...a, seat: seatBy.get(a.id) ?? null })),
    claims: claimsBy.get(inv.id) ?? [],
  }));
}

export async function getContributions(eventId: string) {
  const items = await db
    .select()
    .from(schema.contributionItems)
    .where(eq(schema.contributionItems.eventId, eventId))
    .orderBy(asc(schema.contributionItems.sort), asc(schema.contributionItems.createdAt));
  const claims = await db
    .select({
      id: schema.contributionClaims.id,
      itemId: schema.contributionClaims.itemId,
      invitationId: schema.contributionClaims.invitationId,
      claimantName: schema.contributionClaims.claimantName,
      note: schema.contributionClaims.note,
      createdAt: schema.contributionClaims.createdAt,
      invitationName: schema.invitations.name,
    })
    .from(schema.contributionClaims)
    .leftJoin(schema.invitations, eq(schema.invitations.id, schema.contributionClaims.invitationId))
    .where(eq(schema.contributionClaims.eventId, eventId))
    .orderBy(asc(schema.contributionClaims.createdAt));
  return items.map((item) => ({ ...item, claims: claims.filter((c) => c.itemId === item.id) }));
}

export type ContributionWithClaims = Awaited<ReturnType<typeof getContributions>>[number];

export async function getAnnouncements(eventId: string) {
  return db
    .select()
    .from(schema.announcements)
    .where(eq(schema.announcements.eventId, eventId))
    .orderBy(desc(schema.announcements.pinned), desc(schema.announcements.createdAt));
}

export async function getMedia(id: string | null) {
  if (!id) return null;
  const [m] = await db.select().from(schema.media).where(eq(schema.media.id, id)).limit(1);
  return m ?? null;
}

/** Dietary needs summary for catering (confirmed attendees only). */
export async function getDietarySummary(eventId: string) {
  const rows = await db
    .select({ name: schema.attendees.name, dietary: schema.attendees.dietary, allergies: schema.attendees.allergies, isChild: schema.attendees.isChild })
    .from(schema.attendees)
    .innerJoin(schema.invitations, eq(schema.invitations.id, schema.attendees.invitationId))
    .where(and(eq(schema.attendees.eventId, eventId), eq(schema.invitations.status, "yes"), dsql`${schema.attendees.attending} is distinct from false`));
  const counts = new Map<string, number>();
  const allergies: { name: string; allergies: string }[] = [];
  for (const r of rows) {
    for (const d of r.dietary) counts.set(d, (counts.get(d) ?? 0) + 1);
    if (r.allergies) allergies.push({ name: r.name, allergies: r.allergies });
  }
  return { counts: [...counts.entries()].sort((a, b) => b[1] - a[1]), allergies, total: rows.length };
}
