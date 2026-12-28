import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, ne, notInArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { computeSeatPlacements, reconcileSeats } from "@/lib/seating/geometry";
import type { PlanDoc, Seat, TableShape } from "@/lib/seating/types";
import { ELEMENT_SHAPES, TABLE_SHAPES, TABLE_STYLES } from "@/lib/seating/types";
import { getSeatableGuests } from "@/server/seating";

const num = (min: number, max: number) => z.number().finite().min(min).max(max);
const tableShapes = TABLE_SHAPES.map((s) => s.value) as [string, ...string[]];
const elementShapes = ELEMENT_SHAPES.map((s) => s.value) as [string, ...string[]];
const styles = ["default", ...TABLE_STYLES.map((s) => s.value as string)] as [string, ...string[]];

const seatSchema = z.object({
  id: z.uuid(),
  side: z.enum(["around", "top", "right", "bottom", "left"]),
  index: z.number().int().min(0).max(60),
  locked: z.boolean(),
  status: z.enum(["open", "reserved", "unavailable"]),
  note: z.string().max(200).nullable(),
});

const objectSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(["table", "element"]),
    shape: z.string(),
    label: z.string().max(60),
    number: z.number().int().min(0).max(9999).nullable(),
    x: num(-5000, 25000),
    y: num(-5000, 25000),
    w: num(10, 10000),
    h: num(10, 10000),
    rotation: num(-3600, 3600),
    style: z.enum(styles),
    seatConfig: z
      .object({
        count: z.number().int().min(0).max(60).optional(),
        top: z.number().int().min(0).max(40).optional(),
        right: z.number().int().min(0).max(40).optional(),
        bottom: z.number().int().min(0).max(40).optional(),
        left: z.number().int().min(0).max(40).optional(),
      })
      .nullable(),
    locked: z.boolean(),
    z: z.number().int().min(-100000).max(100000),
    seats: z.array(seatSchema).max(200),
  })
  .refine((o) => (o.kind === "table" ? tableShapes.includes(o.shape) : elementShapes.includes(o.shape)), { error: "Neznana oblika." });

export const planDocSchema = z.object({
  room: z.object({
    width: z.number().int().min(200).max(20000),
    height: z.number().int().min(200).max(20000),
    gridSize: z.number().int().min(10).max(500),
    snap: z.boolean(),
    showGrid: z.boolean(),
  }),
  objects: z.array(objectSchema).max(600),
  assignments: z.record(z.uuid(), z.uuid()),
  rules: z
    .array(
      z.object({
        id: z.uuid(),
        kind: z.enum(["together", "apart", "table"]),
        attendeeId: z.uuid(),
        otherAttendeeId: z.uuid().nullable(),
        tableId: z.uuid().nullable(),
      }),
    )
    .max(1000),
});

export type DroppedAssignment = { attendeeId: string; reason: "not_attending" | "seat_missing" | "seat_unavailable" | "duplicate" };

export type SaveResult =
  | { ok: true; revision: number; dropped: DroppedAssignment[] }
  | { ok: false; status: 409; revision: number }
  | { ok: false; status: 400; error: string };

/**
 * Persists a full editor snapshot. The client sends the whole document with the revision it
 * was based on; a stale revision is rejected so that two windows cannot silently overwrite
 * each other. Seat layouts are re-derived from the table configuration on the server, and
 * assignments are re-validated against the current guest list.
 */
export async function savePlan(eventId: string, baseRevision: number, input: unknown): Promise<SaveResult> {
  const parsed = planDocSchema.safeParse(input);
  if (!parsed.success) return { ok: false, status: 400, error: "Načrt vsebuje neveljavne podatke." };
  const doc = parsed.data as PlanDoc;

  const objectIds = doc.objects.map((o) => o.id);
  if (new Set(objectIds).size !== objectIds.length) return { ok: false, status: 400, error: "Podvojeni elementi v načrtu." };

  // Server-side seat reconciliation: every table gets exactly the slots its configuration defines.
  const seen = new Set<string>();
  for (const o of doc.objects) {
    if (o.kind !== "table") {
      o.seats = [];
      o.seatConfig = null;
      continue;
    }
    const valid = o.seats.filter((s) => !seen.has(s.id));
    o.seats = reconcileSeats(valid, o.shape as TableShape, o.seatConfig ?? {}, randomUUID);
    for (const s of o.seats) seen.add(s.id);
  }
  const allSeats = doc.objects.flatMap((o) => o.seats.map((s) => ({ ...s, objectId: o.id })));
  const seatIds = allSeats.map((s) => s.id);

  const eligible = new Set((await getSeatableGuests(eventId)).map((g) => g.id));

  return db.transaction(async (tx) => {
    const [plan] = await tx.select().from(schema.seatingPlans).where(eq(schema.seatingPlans.eventId, eventId)).for("update");
    if (!plan) return { ok: false as const, status: 400 as const, error: "Načrt ne obstaja." };
    if (plan.revision !== baseRevision) return { ok: false as const, status: 409 as const, revision: plan.revision };

    // Client-generated ids must not collide with another plan's rows.
    if (objectIds.length) {
      const foreign = await tx
        .select({ id: schema.planObjects.id })
        .from(schema.planObjects)
        .where(and(inArray(schema.planObjects.id, objectIds), ne(schema.planObjects.planId, plan.id)))
        .limit(1);
      if (foreign.length) return { ok: false as const, status: 400 as const, error: "Neveljaven identifikator elementa." };
    }
    if (seatIds.length) {
      const foreign = await tx
        .select({ id: schema.planSeats.id })
        .from(schema.planSeats)
        .where(and(inArray(schema.planSeats.id, seatIds), ne(schema.planSeats.planId, plan.id)))
        .limit(1);
      if (foreign.length) return { ok: false as const, status: 400 as const, error: "Neveljaven identifikator sedeža." };
    }

    // Assignments: valid seat, usable, eligible attendee, at most one seat per person.
    const seatById = new Map(allSeats.map((s) => [s.id, s]));
    const dropped: DroppedAssignment[] = [];
    const usedAttendees = new Set<string>();
    const assignments: { seatId: string; attendeeId: string }[] = [];
    for (const [seatId, attendeeId] of Object.entries(doc.assignments)) {
      const seat = seatById.get(seatId);
      if (!eligible.has(attendeeId)) dropped.push({ attendeeId, reason: "not_attending" });
      else if (!seat) dropped.push({ attendeeId, reason: "seat_missing" });
      else if (seat.status === "unavailable") dropped.push({ attendeeId, reason: "seat_unavailable" });
      else if (usedAttendees.has(attendeeId)) dropped.push({ attendeeId, reason: "duplicate" });
      else {
        usedAttendees.add(attendeeId);
        assignments.push({ seatId, attendeeId });
      }
    }

    const tableIds = new Set(doc.objects.filter((o) => o.kind === "table").map((o) => o.id));
    const rules = doc.rules.filter(
      (r) =>
        eligible.has(r.attendeeId) &&
        (r.kind === "table" ? !!r.tableId && tableIds.has(r.tableId) : !!r.otherAttendeeId && eligible.has(r.otherAttendeeId) && r.otherAttendeeId !== r.attendeeId),
    );

    // Order matters: assignments → rules → seats → objects (FKs), then re-insert.
    await tx.delete(schema.seatAssignments).where(eq(schema.seatAssignments.planId, plan.id));
    await tx.delete(schema.seatingRules).where(eq(schema.seatingRules.planId, plan.id));
    await tx.delete(schema.planSeats).where(eq(schema.planSeats.planId, plan.id));
    // Objects are upserted below; only those removed in the editor are deleted.
    await tx
      .delete(schema.planObjects)
      .where(objectIds.length ? and(eq(schema.planObjects.planId, plan.id), notInArray(schema.planObjects.id, objectIds)) : eq(schema.planObjects.planId, plan.id));

    for (const o of doc.objects) {
      const values = {
        planId: plan.id,
        kind: o.kind,
        shape: o.shape,
        label: o.label.trim(),
        number: o.number,
        x: o.x,
        y: o.y,
        width: o.w,
        height: o.h,
        rotation: ((o.rotation % 360) + 360) % 360,
        style: o.style,
        seatConfig: (o.seatConfig ?? null) as Record<string, number> | null,
        locked: o.locked,
        z: o.z,
      };
      await tx
        .insert(schema.planObjects)
        .values({ id: o.id, ...values })
        .onConflictDoUpdate({ target: schema.planObjects.id, set: { ...values, updatedAt: new Date() } });
    }

    const seatRows = doc.objects.flatMap((o) => {
      if (o.kind !== "table") return [];
      const placements = computeSeatPlacements(o.shape as TableShape, o.w, o.h, o.seatConfig ?? {});
      const byKey = new Map(placements.map((p) => [`${p.side}:${p.index}`, p]));
      return o.seats.map((s: Seat) => {
        const p = byKey.get(`${s.side}:${s.index}`)!;
        return {
          id: s.id,
          planId: plan.id,
          objectId: o.id,
          side: s.side,
          sideIndex: s.index,
          number: p.number,
          x: p.x,
          y: p.y,
          angle: p.angle,
          locked: s.locked,
          status: s.status,
          note: s.note?.trim() || null,
        };
      });
    });
    for (let i = 0; i < seatRows.length; i += 500) await tx.insert(schema.planSeats).values(seatRows.slice(i, i + 500));
    if (assignments.length) {
      await tx.insert(schema.seatAssignments).values(assignments.map((a) => ({ ...a, planId: plan.id, eventId })));
    }
    if (rules.length) {
      await tx.insert(schema.seatingRules).values(rules.map((r) => ({ id: r.id, planId: plan.id, kind: r.kind, attendeeId: r.attendeeId, otherAttendeeId: r.kind === "table" ? null : r.otherAttendeeId, tableId: r.kind === "table" ? r.tableId : null })));
    }

    const revision = plan.revision + 1;
    await tx
      .update(schema.seatingPlans)
      .set({
        revision,
        roomWidth: doc.room.width,
        roomHeight: doc.room.height,
        gridSize: doc.room.gridSize,
        snapToGrid: doc.room.snap,
        showGrid: doc.room.showGrid,
        updatedAt: new Date(),
      })
      .where(eq(schema.seatingPlans.id, plan.id));
    return { ok: true as const, revision, dropped };
  });
}
