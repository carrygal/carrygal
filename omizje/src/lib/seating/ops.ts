/**
 * Pure operations on a seating-plan document. Every function returns a new document (or the
 * same reference when nothing changed) so the editor can keep an undo history cheaply.
 */
import { ELEMENT_DEFAULTS, TABLE_DEFAULTS, minimumTableSize, objectBounds, reconcileSeats, seatCountOf, tableDisplayName, worldSeats } from "./geometry";
import type { ElementShape, PlanDoc, PlanObject, Seat, SeatConfig, SeatableGuest, SeatingRule, TableShape } from "./types";

export type IdGen = () => string;

export const uuid: IdGen = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16));

export function snap(v: number, grid: number, on: boolean) {
  return on && grid > 0 ? Math.round(v / grid) * grid : Math.round(v);
}

export function normAngle(deg: number) {
  return ((Math.round(deg * 10) / 10) % 360 + 360) % 360;
}

function nextZ(doc: PlanDoc) {
  return doc.objects.reduce((m, o) => Math.max(m, o.z), 0) + 1;
}

export function nextTableNumber(doc: PlanDoc) {
  return doc.objects.filter((o) => o.kind === "table").reduce((m, o) => Math.max(m, o.number ?? 0), 0) + 1;
}

/** Index of seat → table for quick lookups. */
export function seatIndex(doc: PlanDoc) {
  const map = new Map<string, { obj: PlanObject; seat: Seat }>();
  for (const o of doc.objects) for (const s of o.seats) map.set(s.id, { obj: o, seat: s });
  return map;
}

export function seatOfAttendee(doc: PlanDoc) {
  const map = new Map<string, string>();
  for (const [seatId, attendeeId] of Object.entries(doc.assignments)) map.set(attendeeId, seatId);
  return map;
}

/* ───────────── Creating objects ───────────── */

export function createTable(doc: PlanDoc, shape: TableShape, x: number, y: number, id: IdGen = uuid): PlanObject {
  const d = TABLE_DEFAULTS[shape];
  const cfg: SeatConfig = { ...d.cfg };
  return {
    id: id(),
    kind: "table",
    shape,
    label: "",
    number: nextTableNumber(doc),
    x,
    y,
    w: d.w,
    h: d.h,
    rotation: 0,
    style: "linen",
    seatConfig: cfg,
    locked: false,
    z: nextZ(doc),
    seats: reconcileSeats([], shape, cfg, id),
  };
}

export function createElement(doc: PlanDoc, shape: ElementShape, x: number, y: number, id: IdGen = uuid): PlanObject {
  const d = ELEMENT_DEFAULTS[shape];
  return {
    id: id(),
    kind: "element",
    shape,
    label: d.label,
    number: null,
    x,
    y,
    w: d.w,
    h: d.h,
    rotation: 0,
    style: "default",
    seatConfig: null,
    locked: false,
    z: shape === "dancefloor" || shape === "kitchen" ? -1 : nextZ(doc),
    seats: [],
  };
}

/** Finds a free spot near (x, y) so a new object does not land on top of another. */
export function freeSpot(doc: PlanDoc, obj: PlanObject, x: number, y: number, grid: number) {
  const step = Math.max(grid, 50);
  const overlaps = (cx: number, cy: number) => {
    const b = objectBounds({ ...obj, x: cx, y: cy });
    return doc.objects.some((o) => {
      if (o.kind === "element" && (o.shape === "dancefloor" || o.shape === "kitchen")) return false;
      const c = objectBounds(o);
      return b.minX < c.maxX && b.maxX > c.minX && b.minY < c.maxY && b.maxY > c.minY;
    });
  };
  if (!overlaps(x, y)) return { x, y };
  for (let r = 1; r < 40; r++) {
    for (let i = -r; i <= r; i++) {
      for (const [dx, dy] of [
        [i, -r],
        [r, i],
        [-i, r],
        [-r, -i],
      ]) {
        const cx = x + dx * step * 2;
        const cy = y + dy * step * 2;
        if (cx < 0 || cy < 0 || cx > doc.room.width || cy > doc.room.height) continue;
        if (!overlaps(cx, cy)) return { x: cx, y: cy };
      }
    }
  }
  return { x, y };
}

export function addObjects(doc: PlanDoc, objs: PlanObject[]): PlanDoc {
  return { ...doc, objects: [...doc.objects, ...objs] };
}

/* ───────────── Editing objects ───────────── */

export type ObjectPatch = Partial<Pick<PlanObject, "label" | "number" | "x" | "y" | "w" | "h" | "rotation" | "style" | "seatConfig" | "locked" | "shape">>;

/**
 * Applies a patch to one object. For tables the seat list is reconciled with the new
 * configuration (seat identities are kept where possible); assignments on removed seats are
 * released and returned so the UI can tell the organizer.
 */
export function updateObject(doc: PlanDoc, id: string, patch: ObjectPatch, gen: IdGen = uuid): { doc: PlanDoc; released: string[] } {
  const obj = doc.objects.find((o) => o.id === id);
  if (!obj) return { doc, released: [] };
  let next: PlanObject = { ...obj, ...patch };
  if (patch.rotation !== undefined) next.rotation = normAngle(patch.rotation);
  let released: string[] = [];
  let assignments = doc.assignments;
  if (next.kind === "table" && (patch.shape !== undefined || patch.seatConfig !== undefined || patch.w !== undefined || patch.h !== undefined)) {
    const shape = next.shape as TableShape;
    if (patch.shape && patch.shape !== obj.shape) {
      // Converting between "around" and side-based layouts: carry the seat count over.
      const wasAround = ["round", "oval", "halfround"].includes(obj.shape);
      const isAround = ["round", "oval", "halfround"].includes(shape);
      const total = seatCountOf(obj);
      if (wasAround !== isAround) next.seatConfig = isAround ? { count: total } : distributeSides(shape, total);
      const d = TABLE_DEFAULTS[shape];
      if (patch.w === undefined) next.w = d.w;
      if (patch.h === undefined) next.h = d.h;
      if (shape === "round" || shape === "square") next.h = next.w;
    }
    if (shape === "round" && patch.w !== undefined && patch.h === undefined) next.h = next.w;
    if (shape === "round" && patch.h !== undefined && patch.w === undefined) next.w = next.h;
    const min = minimumTableSize(shape, next.seatConfig ?? {});
    next.w = Math.max(next.w, min.w);
    next.h = Math.max(next.h, shape === "round" ? next.w : min.h);
    if (shape === "round") next.w = next.h = Math.max(next.w, next.h);
    const seats = reconcileSeats(obj.seats, shape, next.seatConfig ?? {}, gen);
    const kept = new Set(seats.map((s) => s.id));
    const removed = obj.seats.filter((s) => !kept.has(s.id)).map((s) => s.id);
    if (removed.length) {
      assignments = { ...assignments };
      for (const sid of removed) {
        if (assignments[sid]) released.push(assignments[sid]);
        delete assignments[sid];
      }
    }
    next = { ...next, seats };
  } else if (next.kind === "element" && (patch.w !== undefined || patch.h !== undefined)) {
    next.w = Math.max(10, next.w);
    next.h = Math.max(10, next.h);
  }
  released = [...new Set(released)];
  return { doc: { ...doc, assignments, objects: doc.objects.map((o) => (o.id === id ? next : o)) }, released };
}

/** Spreads `total` chairs over the sides of a rectangular table type. */
export function distributeSides(shape: TableShape, total: number): SeatConfig {
  if (shape === "banquet") {
    const ends = total >= 10 ? 1 : 0;
    const rest = total - ends * 2;
    return { top: Math.ceil(rest / 2), bottom: Math.floor(rest / 2), left: ends, right: ends };
  }
  if (shape === "square") {
    const q = Math.floor(total / 4);
    const r = total % 4;
    return { top: q + (r > 0 ? 1 : 0), right: q + (r > 1 ? 1 : 0), bottom: q + (r > 2 ? 1 : 0), left: q };
  }
  const ends = total >= 6 ? 1 : 0;
  const rest = total - ends * 2;
  return { top: Math.ceil(rest / 2), bottom: Math.floor(rest / 2), left: ends, right: ends };
}

export function moveObjects(doc: PlanDoc, ids: Set<string>, dx: number, dy: number): PlanDoc {
  if (!dx && !dy) return doc;
  return { ...doc, objects: doc.objects.map((o) => (ids.has(o.id) && !o.locked ? { ...o, x: o.x + dx, y: o.y + dy } : o)) };
}

export function setPositions(doc: PlanDoc, positions: Map<string, { x: number; y: number }>): PlanDoc {
  return { ...doc, objects: doc.objects.map((o) => (positions.has(o.id) ? { ...o, ...positions.get(o.id)! } : o)) };
}

export function deleteObjects(doc: PlanDoc, ids: Set<string>): PlanDoc {
  const removedSeats = new Set(doc.objects.filter((o) => ids.has(o.id)).flatMap((o) => o.seats.map((s) => s.id)));
  const assignments = Object.fromEntries(Object.entries(doc.assignments).filter(([sid]) => !removedSeats.has(sid)));
  return {
    ...doc,
    objects: doc.objects.filter((o) => !ids.has(o.id)),
    assignments,
    rules: doc.rules.filter((r) => !(r.kind === "table" && r.tableId && ids.has(r.tableId))),
  };
}

/** Inserts copies of the given objects (new ids, fresh seats, next table numbers). */
export function cloneObjects(doc: PlanDoc, objs: PlanObject[], offset: number, gen: IdGen = uuid): { doc: PlanDoc; ids: string[] } {
  let number = nextTableNumber(doc);
  let z = nextZ(doc);
  const copies = objs.map((o) => ({
    ...o,
    id: gen(),
    x: o.x + offset,
    y: o.y + offset,
    locked: false,
    number: o.kind === "table" ? number++ : null,
    label: o.kind === "table" ? "" : o.label,
    z: z++,
    seats: o.seats.map((s) => ({ ...s, id: gen(), locked: false, note: null, status: s.status === "unavailable" ? s.status : ("open" as const) })),
  }));
  return { doc: { ...doc, objects: [...doc.objects, ...copies] }, ids: copies.map((c) => c.id) };
}

export function duplicateObjects(doc: PlanDoc, ids: Set<string>, offset: number, gen: IdGen = uuid) {
  return cloneObjects(doc, doc.objects.filter((o) => ids.has(o.id)), offset, gen);
}

export function bringToFront(doc: PlanDoc, ids: Set<string>): PlanDoc {
  let z = nextZ(doc);
  return { ...doc, objects: doc.objects.map((o) => (ids.has(o.id) ? { ...o, z: z++ } : o)) };
}

export function sendToBack(doc: PlanDoc, ids: Set<string>): PlanDoc {
  let z = doc.objects.reduce((m, o) => Math.min(m, o.z), 0) - ids.size;
  return { ...doc, objects: doc.objects.map((o) => (ids.has(o.id) ? { ...o, z: z++ } : o)) };
}

export type AlignMode = "left" | "centerX" | "right" | "top" | "centerY" | "bottom" | "distributeX" | "distributeY";

export function alignObjects(doc: PlanDoc, ids: Set<string>, mode: AlignMode): PlanDoc {
  const objs = doc.objects.filter((o) => ids.has(o.id) && !o.locked);
  if (objs.length < 2) return doc;
  const b = objs.map((o) => ({ o, b: objectBounds(o) }));
  const pos = new Map<string, { x: number; y: number }>();
  const minX = Math.min(...b.map((x) => x.b.minX));
  const maxX = Math.max(...b.map((x) => x.b.maxX));
  const minY = Math.min(...b.map((x) => x.b.minY));
  const maxY = Math.max(...b.map((x) => x.b.maxY));
  for (const { o, b: ob } of b) {
    const hw = (ob.maxX - ob.minX) / 2;
    const hh = (ob.maxY - ob.minY) / 2;
    if (mode === "left") pos.set(o.id, { x: minX + hw, y: o.y });
    if (mode === "right") pos.set(o.id, { x: maxX - hw, y: o.y });
    if (mode === "centerX") pos.set(o.id, { x: (minX + maxX) / 2, y: o.y });
    if (mode === "top") pos.set(o.id, { x: o.x, y: minY + hh });
    if (mode === "bottom") pos.set(o.id, { x: o.x, y: maxY - hh });
    if (mode === "centerY") pos.set(o.id, { x: o.x, y: (minY + maxY) / 2 });
  }
  if (mode === "distributeX" || mode === "distributeY") {
    const key = mode === "distributeX" ? "x" : "y";
    const sorted = [...objs].sort((a, c) => a[key] - c[key]);
    const first = sorted[0][key];
    const last = sorted[sorted.length - 1][key];
    sorted.forEach((o, i) => {
      const v = first + ((last - first) * i) / (sorted.length - 1);
      pos.set(o.id, key === "x" ? { x: v, y: o.y } : { x: o.x, y: v });
    });
  }
  return setPositions(doc, pos);
}

/* ───────────── Seats & assignments ───────────── */

export type AssignResult = { doc: PlanDoc; error?: string; displaced?: string; swappedWith?: string };

/**
 * Seats a guest. Moving a seated guest onto an occupied seat swaps the two; placing an
 * unseated guest on an occupied seat moves the previous occupant back to the unseated list
 * (reported via `displaced`). Locked and unavailable seats are respected.
 */
export function assignSeat(doc: PlanDoc, attendeeId: string, seatId: string): AssignResult {
  const idx = seatIndex(doc);
  const target = idx.get(seatId);
  if (!target) return { doc, error: "Sedež ne obstaja več." };
  if (target.seat.status === "unavailable") return { doc, error: "Ta sedež ni na voljo." };
  const occupant = doc.assignments[seatId];
  if (occupant === attendeeId) return { doc };
  const currentSeat = seatOfAttendee(doc).get(attendeeId) ?? null;
  if (currentSeat && idx.get(currentSeat)?.seat.locked) return { doc, error: "Sedež tega gosta je zaklenjen. Najprej ga odklenite." };
  if (occupant && target.seat.locked) return { doc, error: "Ta sedež je zaklenjen." };
  const assignments = { ...doc.assignments };
  if (currentSeat) delete assignments[currentSeat];
  assignments[seatId] = attendeeId;
  if (occupant) {
    if (currentSeat) {
      assignments[currentSeat] = occupant;
      return { doc: { ...doc, assignments }, swappedWith: occupant };
    }
    return { doc: { ...doc, assignments }, displaced: occupant };
  }
  return { doc: { ...doc, assignments } };
}

/** Seats a whole party on consecutive free seats of one table, starting at `seatId`. */
export function assignGroup(doc: PlanDoc, attendeeIds: string[], seatId: string): AssignResult & { placed: number } {
  const idx = seatIndex(doc);
  const start = idx.get(seatId);
  if (!start) return { doc, error: "Sedež ne obstaja več.", placed: 0 };
  const table = start.obj;
  const n = table.seats.length;
  const startIdx = table.seats.findIndex((s) => s.id === seatId);
  const bySeat = seatOfAttendee(doc);
  const lockedMembers = attendeeIds.filter((a) => {
    const s = bySeat.get(a);
    return s && idx.get(s)?.seat.locked;
  });
  const movable = attendeeIds.filter((a) => !lockedMembers.includes(a));
  const assignments = { ...doc.assignments };
  for (const a of movable) {
    const s = bySeat.get(a);
    if (s) delete assignments[s];
  }
  const free: string[] = [];
  for (let k = 0; k < n && free.length < movable.length; k++) {
    const s = table.seats[(startIdx + k) % n];
    if (s.status !== "unavailable" && !assignments[s.id]) free.push(s.id);
  }
  if (free.length < movable.length) {
    return { doc, error: `Za mizi »${tableDisplayName(table)}« ni dovolj prostih sedežev (potrebnih ${movable.length}, prostih ${free.length}).`, placed: 0 };
  }
  movable.forEach((a, i) => (assignments[free[i]] = a));
  return { doc: { ...doc, assignments }, placed: movable.length, error: lockedMembers.length ? "Nekateri člani imajo zaklenjen sedež in so ostali na svojem mestu." : undefined };
}

export function unassign(doc: PlanDoc, seatIds: string[], respectLocks = true): { doc: PlanDoc; skipped: number } {
  const idx = seatIndex(doc);
  const assignments = { ...doc.assignments };
  let skipped = 0;
  for (const sid of seatIds) {
    if (!assignments[sid]) continue;
    if (respectLocks && idx.get(sid)?.seat.locked) {
      skipped++;
      continue;
    }
    delete assignments[sid];
  }
  return { doc: { ...doc, assignments }, skipped };
}

export function unassignAttendee(doc: PlanDoc, attendeeId: string): AssignResult {
  const seat = seatOfAttendee(doc).get(attendeeId);
  if (!seat) return { doc };
  if (seatIndex(doc).get(seat)?.seat.locked) return { doc, error: "Sedež je zaklenjen. Najprej ga odklenite." };
  const assignments = { ...doc.assignments };
  delete assignments[seat];
  return { doc: { ...doc, assignments } };
}

export function updateSeat(doc: PlanDoc, seatId: string, patch: Partial<Pick<Seat, "locked" | "status" | "note">>): PlanDoc {
  const assignments = { ...doc.assignments };
  if (patch.status === "unavailable") delete assignments[seatId];
  return {
    ...doc,
    assignments,
    objects: doc.objects.map((o) => (o.seats.some((s) => s.id === seatId) ? { ...o, seats: o.seats.map((s) => (s.id === seatId ? { ...s, ...patch } : s)) } : o)),
  };
}

/** Removes assignments that refer to people who are no longer seatable. */
export function pruneAssignments(doc: PlanDoc, guests: SeatableGuest[]): { doc: PlanDoc; removed: string[] } {
  const ok = new Set(guests.map((g) => g.id));
  const removed: string[] = [];
  const assignments: Record<string, string> = {};
  for (const [sid, aid] of Object.entries(doc.assignments)) {
    if (ok.has(aid)) assignments[sid] = aid;
    else removed.push(aid);
  }
  const rules = doc.rules.filter((r) => ok.has(r.attendeeId) && (!r.otherAttendeeId || ok.has(r.otherAttendeeId)));
  if (!removed.length && rules.length === doc.rules.length) return { doc, removed };
  return { doc: { ...doc, assignments, rules }, removed };
}

/* ───────────── Rules ───────────── */

export function addRule(doc: PlanDoc, rule: Omit<SeatingRule, "id">, gen: IdGen = uuid): PlanDoc {
  const dup = doc.rules.some(
    (r) =>
      r.kind === rule.kind &&
      ((r.attendeeId === rule.attendeeId && r.otherAttendeeId === rule.otherAttendeeId && r.tableId === rule.tableId) ||
        (r.kind !== "table" && r.attendeeId === rule.otherAttendeeId && r.otherAttendeeId === rule.attendeeId)),
  );
  if (dup) return doc;
  // A person can have only one table preference.
  const rules = rule.kind === "table" ? doc.rules.filter((r) => !(r.kind === "table" && r.attendeeId === rule.attendeeId)) : doc.rules;
  return { ...doc, rules: [...rules, { ...rule, id: gen() }] };
}

export function removeRule(doc: PlanDoc, id: string): PlanDoc {
  return { ...doc, rules: doc.rules.filter((r) => r.id !== id) };
}

export type Conflict = { ruleId: string; kind: SeatingRule["kind"]; message: string; seatIds: string[] };

export function findConflicts(doc: PlanDoc, guests: SeatableGuest[]): Conflict[] {
  const name = new Map(guests.map((g) => [g.id, g.name]));
  const bySeat = seatOfAttendee(doc);
  const idx = seatIndex(doc);
  const tableOf = (aid: string) => {
    const s = bySeat.get(aid);
    return s ? idx.get(s)?.obj ?? null : null;
  };
  const out: Conflict[] = [];
  for (const r of doc.rules) {
    const a = name.get(r.attendeeId);
    if (!a) continue;
    const ta = tableOf(r.attendeeId);
    if (r.kind === "table") {
      if (ta && r.tableId && ta.id !== r.tableId) {
        const want = doc.objects.find((o) => o.id === r.tableId);
        out.push({ ruleId: r.id, kind: r.kind, message: `${a} naj sedi za mizo »${want ? tableDisplayName(want) : "?"}«, sedi pa za »${tableDisplayName(ta)}«.`, seatIds: [bySeat.get(r.attendeeId)!] });
      }
      continue;
    }
    const b = r.otherAttendeeId ? name.get(r.otherAttendeeId) : undefined;
    if (!b || !r.otherAttendeeId) continue;
    const tb = tableOf(r.otherAttendeeId);
    if (!ta || !tb) continue;
    if (r.kind === "together" && ta.id !== tb.id)
      out.push({ ruleId: r.id, kind: r.kind, message: `${a} in ${b} naj sedita skupaj, a sedita za različnima mizama.`, seatIds: [bySeat.get(r.attendeeId)!, bySeat.get(r.otherAttendeeId)!] });
    if (r.kind === "apart" && ta.id === tb.id)
      out.push({ ruleId: r.id, kind: r.kind, message: `${a} in ${b} naj ne sedita skupaj, a sedita za isto mizo »${tableDisplayName(ta)}«.`, seatIds: [bySeat.get(r.attendeeId)!, bySeat.get(r.otherAttendeeId)!] });
  }
  return out;
}

/* ───────────── Stats ───────────── */

export function planStats(doc: PlanDoc, guests: SeatableGuest[]) {
  const tables = doc.objects.filter((o) => o.kind === "table");
  const seats = tables.flatMap((t) => t.seats);
  const usable = seats.filter((s) => s.status !== "unavailable").length;
  const ids = new Set(guests.map((g) => g.id));
  const seated = Object.values(doc.assignments).filter((a) => ids.has(a)).length;
  return { tables: tables.length, seats: usable, seated, unseated: guests.length - seated, free: usable - seated };
}

/** World position of a seat (for focusing the view on it). */
export function seatWorldPosition(doc: PlanDoc, seatId: string) {
  for (const o of doc.objects) {
    if (!o.seats.some((s) => s.id === seatId)) continue;
    const ws = worldSeats(o).find((w) => w.seat.id === seatId);
    if (ws) return { x: ws.x, y: ws.y };
  }
  return null;
}
