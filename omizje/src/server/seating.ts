import "server-only";
import { and, asc, eq, inArray, sql as dsql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { PlanDoc, PlanObject, SeatableGuest, SeatingRule, SeatSide, SeatStatus } from "@/lib/seating/types";

export async function getPlanRow(eventId: string) {
  const [plan] = await db.select().from(schema.seatingPlans).where(eq(schema.seatingPlans.eventId, eventId)).limit(1);
  return plan ?? null;
}

export async function ensurePlan(eventId: string) {
  const existing = await getPlanRow(eventId);
  if (existing) return existing;
  await db.insert(schema.seatingPlans).values({ eventId }).onConflictDoNothing();
  return (await getPlanRow(eventId))!;
}

/** Reads the persisted plan into the editor's document model. */
export async function loadPlanDoc(planId: string): Promise<{ doc: PlanDoc; revision: number }> {
  const [plan] = await db.select().from(schema.seatingPlans).where(eq(schema.seatingPlans.id, planId));
  const objects = await db.select().from(schema.planObjects).where(eq(schema.planObjects.planId, planId)).orderBy(asc(schema.planObjects.z));
  const seats = await db.select().from(schema.planSeats).where(eq(schema.planSeats.planId, planId)).orderBy(asc(schema.planSeats.number));
  const assignments = await db.select().from(schema.seatAssignments).where(eq(schema.seatAssignments.planId, planId));
  const rules = await db.select().from(schema.seatingRules).where(eq(schema.seatingRules.planId, planId)).orderBy(asc(schema.seatingRules.createdAt));

  const seatsByObject = new Map<string, typeof seats>();
  for (const s of seats) {
    const arr = seatsByObject.get(s.objectId) ?? [];
    arr.push(s);
    seatsByObject.set(s.objectId, arr);
  }
  const docObjects: PlanObject[] = objects.map((o) => ({
    id: o.id,
    kind: o.kind as PlanObject["kind"],
    shape: o.shape as PlanObject["shape"],
    label: o.label,
    number: o.number,
    x: o.x,
    y: o.y,
    w: o.width,
    h: o.height,
    rotation: o.rotation,
    style: o.style,
    seatConfig: o.seatConfig ?? null,
    locked: o.locked,
    z: o.z,
    seats: (seatsByObject.get(o.id) ?? []).map((s) => ({
      id: s.id,
      side: s.side as SeatSide,
      index: s.sideIndex,
      locked: s.locked,
      status: s.status as SeatStatus,
      note: s.note,
    })),
  }));
  return {
    revision: plan.revision,
    doc: {
      room: { width: plan.roomWidth, height: plan.roomHeight, gridSize: plan.gridSize, snap: plan.snapToGrid, showGrid: plan.showGrid },
      objects: docObjects,
      assignments: Object.fromEntries(assignments.map((a) => [a.seatId, a.attendeeId])),
      rules: rules.map<SeatingRule>((r) => ({
        id: r.id,
        kind: r.kind as SeatingRule["kind"],
        attendeeId: r.attendeeId,
        otherAttendeeId: r.otherAttendeeId,
        tableId: r.tableId,
      })),
    },
  };
}

/** People who can be placed on the plan: attendees of confirmed (and tentative) invitations. */
export async function getSeatableGuests(eventId: string): Promise<SeatableGuest[]> {
  const rows = await db
    .select({
      id: schema.attendees.id,
      name: schema.attendees.name,
      isChild: schema.attendees.isChild,
      dietary: schema.attendees.dietary,
      allergies: schema.attendees.allergies,
      invitationId: schema.invitations.id,
      invitationName: schema.invitations.name,
      status: schema.invitations.status,
      isVip: schema.invitations.isVip,
      groupId: schema.invitations.groupId,
      groupName: schema.guestGroups.name,
      groupColor: schema.guestGroups.color,
    })
    .from(schema.attendees)
    .innerJoin(schema.invitations, eq(schema.invitations.id, schema.attendees.invitationId))
    .leftJoin(schema.guestGroups, eq(schema.guestGroups.id, schema.invitations.groupId))
    .where(
      and(
        eq(schema.attendees.eventId, eventId),
        inArray(schema.invitations.status, ["yes", "maybe"]),
        dsql`${schema.attendees.attending} is distinct from false`,
      ),
    )
    .orderBy(asc(schema.invitations.name), dsql`${schema.attendees.isPrimary} desc`, asc(schema.attendees.sort), asc(schema.attendees.createdAt));
  return rows.map((r) => ({ ...r, status: r.status as "yes" | "maybe" }));
}
