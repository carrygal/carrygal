import { describe, expect, it } from "vitest";
import { computeSeatPlacements, minimumTableSize, reconcileSeats, seatSlots } from "@/lib/seating/geometry";
import {
  assignGroup,
  assignSeat,
  createTable,
  deleteObjects,
  findConflicts,
  pruneAssignments,
  unassign,
  updateObject,
  updateSeat,
} from "@/lib/seating/ops";
import { suggestSeating } from "@/lib/seating/suggest";
import type { PlanDoc, SeatableGuest } from "@/lib/seating/types";

let n = 0;
const gen = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

function emptyDoc(): PlanDoc {
  return { room: { width: 2000, height: 1400, gridSize: 50, snap: true, showGrid: true }, objects: [], assignments: {}, rules: [] };
}

function guest(id: string, invitationId: string, extra: Partial<SeatableGuest> = {}): SeatableGuest {
  return { id, name: id, invitationId, invitationName: invitationId, status: "yes", isChild: false, isVip: false, groupId: null, groupName: null, groupColor: null, dietary: [], allergies: null, ...extra };
}

function docWithTables(count: number, seats = 4) {
  let doc = emptyDoc();
  for (let i = 0; i < count; i++) {
    const t = createTable(doc, "round", 300 + i * 400, 300, gen);
    const r = updateObject({ ...doc, objects: [...doc.objects, t] }, t.id, { seatConfig: { count: seats } }, gen);
    doc = r.doc;
  }
  return doc;
}

describe("geometry", () => {
  it("numbers seats clockwise from the top for round tables", () => {
    const p = computeSeatPlacements("round", 160, 160, { count: 4 });
    expect(p.map((x) => x.number)).toEqual([1, 2, 3, 4]);
    expect(p[0].y).toBeLessThan(0); // first chair above the table
    expect(p[1].x).toBeGreaterThan(0); // second to the right
  });

  it("places chairs on the configured sides of rectangular tables", () => {
    const p = computeSeatPlacements("rect", 180, 90, { top: 3, right: 1, bottom: 3, left: 1 });
    expect(p).toHaveLength(8);
    expect(p.filter((x) => x.side === "top").every((x) => x.y < -45)).toBe(true);
    expect(p.filter((x) => x.side === "bottom").every((x) => x.y > 45)).toBe(true);
  });

  it("is deterministic (rounded output)", () => {
    const a = computeSeatPlacements("oval", 240, 130, { count: 10 });
    for (const p of a) {
      expect(Math.round(p.x * 100) / 100).toBe(p.x);
      expect(Math.round(p.y * 100) / 100).toBe(p.y);
    }
  });

  it("keeps seat identities when the configuration grows", () => {
    const first = reconcileSeats([], "round", { count: 4 }, gen);
    const grown = reconcileSeats(first, "round", { count: 6 }, gen);
    expect(grown.slice(0, 4).map((s) => s.id)).toEqual(first.map((s) => s.id));
    expect(grown).toHaveLength(6);
    expect(seatSlots("square", { top: 1, right: 1, bottom: 1, left: 1 })).toHaveLength(4);
  });

  it("grows the minimum table size with the number of chairs", () => {
    expect(minimumTableSize("round", { count: 12 }).w).toBeGreaterThan(minimumTableSize("round", { count: 6 }).w);
  });
});

describe("assignments", () => {
  it("never seats one person twice and swaps seated guests", () => {
    const doc = docWithTables(1);
    const [s1, s2] = doc.objects[0].seats;
    let d = assignSeat(doc, "a", s1.id).doc;
    d = assignSeat(d, "b", s2.id).doc;
    const r = assignSeat(d, "a", s2.id);
    expect(r.swappedWith).toBe("b");
    expect(r.doc.assignments[s2.id]).toBe("a");
    expect(r.doc.assignments[s1.id]).toBe("b");
    expect(Object.values(r.doc.assignments).filter((x) => x === "a")).toHaveLength(1);
  });

  it("reports the displaced occupant when an unseated guest takes an occupied seat", () => {
    const doc = docWithTables(1);
    const [s1] = doc.objects[0].seats;
    const d = assignSeat(doc, "a", s1.id).doc;
    const r = assignSeat(d, "c", s1.id);
    expect(r.displaced).toBe("a");
    expect(Object.values(r.doc.assignments)).toEqual(["c"]);
  });

  it("respects locked and unavailable seats", () => {
    const doc = docWithTables(1);
    const [s1, s2] = doc.objects[0].seats;
    let d = assignSeat(doc, "a", s1.id).doc;
    d = updateSeat(d, s1.id, { locked: true });
    expect(assignSeat(d, "b", s1.id).error).toBeTruthy();
    expect(assignSeat(d, "a", s2.id).error).toBeTruthy(); // cannot move away from a locked seat
    expect(unassign(d, [s1.id]).skipped).toBe(1);
    const u = updateSeat(d, s2.id, { status: "unavailable" });
    expect(assignSeat(u, "b", s2.id).error).toBeTruthy();
  });

  it("seats a party on neighbouring free seats or refuses when there is no room", () => {
    const doc = docWithTables(1, 4);
    const [s1] = doc.objects[0].seats;
    const ok = assignGroup(doc, ["a", "b", "c"], s1.id);
    expect(ok.placed).toBe(3);
    const tooMany = assignGroup(doc, ["a", "b", "c", "d", "e"], s1.id);
    expect(tooMany.placed).toBe(0);
    expect(tooMany.error).toMatch(/ni dovolj prostih sedežev/);
  });

  it("releases guests when seats or tables are removed", () => {
    const doc = docWithTables(1, 6);
    const t = doc.objects[0];
    let d = assignSeat(doc, "a", t.seats[5].id).doc;
    const shrink = updateObject(d, t.id, { seatConfig: { count: 4 } });
    expect(shrink.released).toEqual(["a"]);
    expect(Object.keys(shrink.doc.assignments)).toHaveLength(0);
    d = assignSeat(doc, "b", t.seats[0].id).doc;
    expect(Object.keys(deleteObjects(d, new Set([t.id])).assignments)).toHaveLength(0);
  });

  it("drops assignments of people who no longer attend", () => {
    const doc = docWithTables(1);
    const d = assignSeat(doc, "gone", doc.objects[0].seats[0].id).doc;
    const r = pruneAssignments(d, [guest("x", "i1")]);
    expect(r.removed).toEqual(["gone"]);
  });
});

describe("rules", () => {
  it("detects broken together / apart / table rules", () => {
    const doc = docWithTables(2);
    const [t1, t2] = doc.objects;
    let d = assignSeat(doc, "a", t1.seats[0].id).doc;
    d = assignSeat(d, "b", t2.seats[0].id).doc;
    d = assignSeat(d, "c", t1.seats[1].id).doc;
    d = {
      ...d,
      rules: [
        { id: "r1", kind: "together", attendeeId: "a", otherAttendeeId: "b", tableId: null },
        { id: "r2", kind: "apart", attendeeId: "a", otherAttendeeId: "c", tableId: null },
        { id: "r3", kind: "table", attendeeId: "b", otherAttendeeId: null, tableId: t1.id },
      ],
    };
    const g = ["a", "b", "c"].map((id) => guest(id, `i-${id}`));
    expect(findConflicts(d, g).map((c) => c.ruleId).sort()).toEqual(["r1", "r2", "r3"]);
  });
});

describe("suggestion", () => {
  const guests = [
    guest("p1", "fam"),
    guest("p2", "fam"),
    guest("p3", "fam", { isChild: true }),
    guest("s1", "solo1"),
    guest("s2", "solo2"),
    guest("m1", "maybe", { status: "maybe" }),
  ];

  it("never changes existing assignments and only fills open, unlocked seats", () => {
    let doc = docWithTables(2, 4);
    const [t1] = doc.objects;
    doc = assignSeat(doc, "s1", t1.seats[0].id).doc;
    doc = updateSeat(doc, t1.seats[1].id, { locked: true });
    doc = updateSeat(doc, t1.seats[2].id, { status: "reserved" });
    const s = suggestSeating(doc, guests, { includeMaybe: false });
    expect(Object.keys(s.assignments)).not.toContain(t1.seats[0].id);
    expect(Object.keys(s.assignments)).not.toContain(t1.seats[1].id);
    expect(Object.keys(s.assignments)).not.toContain(t1.seats[2].id);
    expect(Object.values(s.assignments)).not.toContain("s1");
    expect(Object.values(s.assignments)).not.toContain("m1"); // "maybe" excluded unless asked
  });

  it("keeps a household at one table", () => {
    const doc = docWithTables(2, 4);
    const s = suggestSeating(doc, guests, { includeMaybe: true });
    const tableOf = (aid: string) => doc.objects.find((o) => o.seats.some((x) => s.assignments[x.id] === aid))?.id;
    expect(tableOf("p1")).toBeDefined();
    expect(tableOf("p2")).toBe(tableOf("p1"));
    expect(tableOf("p3")).toBe(tableOf("p1"));
    expect(s.unplaced).toHaveLength(0);
  });

  it("honours apart and table rules and reports people without a seat", () => {
    let doc = docWithTables(2, 4);
    const [t1, t2] = doc.objects;
    doc = {
      ...doc,
      rules: [
        { id: "r1", kind: "table", attendeeId: "s2", otherAttendeeId: null, tableId: t2.id },
        { id: "r2", kind: "apart", attendeeId: "s1", otherAttendeeId: "s2", tableId: null },
      ],
    };
    const s = suggestSeating(doc, guests.slice(3, 5), { includeMaybe: false });
    const seatTable = (aid: string) => doc.objects.find((o) => o.seats.some((x) => s.assignments[x.id] === aid))?.id;
    expect(seatTable("s2")).toBe(t2.id);
    expect(seatTable("s1")).toBe(t1.id);

    const tiny = docWithTables(1, 2);
    const r = suggestSeating(tiny, guests, { includeMaybe: true });
    expect(r.unplaced.length).toBe(4);
    expect(r.notes.join(" ")).toMatch(/Brez sedeža ostanejo 4 osebe/);
  });
});
