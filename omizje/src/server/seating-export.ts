import "server-only";
import { computeSeatPlacements, tableDisplayName } from "@/lib/seating/geometry";
import type { PlanDoc, PlanObject, SeatableGuest, SeatStatus, TableShape } from "@/lib/seating/types";
import { getPlanRow, getSeatableGuests, loadPlanDoc } from "./seating";

export type ExportSeat = { number: number; seatId: string; status: SeatStatus; note: string | null; guest: SeatableGuest | null };
export type ExportTable = { obj: PlanObject; name: string; seats: ExportSeat[]; taken: number; usable: number };
export type SeatingExport = {
  doc: PlanDoc;
  tables: ExportTable[];
  index: { guest: SeatableGuest; table: string; seat: number }[];
  unseated: SeatableGuest[];
  occupantNames: Record<string, string>;
};

const collator = new Intl.Collator("sl");

/** Organizer-only snapshot of the seating plan for print, PDF and CSV. */
export async function getSeatingExport(eventId: string): Promise<SeatingExport> {
  const plan = await getPlanRow(eventId);
  const guests = await getSeatableGuests(eventId);
  const doc: PlanDoc = plan
    ? (await loadPlanDoc(plan.id)).doc
    : { room: { width: 2000, height: 1400, gridSize: 50, snap: true, showGrid: true }, objects: [], assignments: {}, rules: [] };
  const byId = new Map(guests.map((g) => [g.id, g]));

  const tables = doc.objects
    .filter((o) => o.kind === "table")
    .sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || collator.compare(tableDisplayName(a), tableDisplayName(b)))
    .map<ExportTable>((obj) => {
      const nums = new Map(computeSeatPlacements(obj.shape as TableShape, obj.w, obj.h, obj.seatConfig ?? {}).map((p) => [`${p.side}:${p.index}`, p.number]));
      const seats = obj.seats
        .map((s) => ({ number: nums.get(`${s.side}:${s.index}`) ?? 0, seatId: s.id, status: s.status, note: s.note, guest: byId.get(doc.assignments[s.id] ?? "") ?? null }))
        .sort((a, b) => a.number - b.number);
      return { obj, name: tableDisplayName(obj), seats, taken: seats.filter((s) => s.guest).length, usable: seats.filter((s) => s.status !== "unavailable").length };
    });

  const index: SeatingExport["index"] = [];
  const seated = new Set<string>();
  const occupantNames: Record<string, string> = {};
  for (const t of tables)
    for (const s of t.seats)
      if (s.guest) {
        index.push({ guest: s.guest, table: t.name, seat: s.number });
        seated.add(s.guest.id);
        occupantNames[s.seatId] = s.guest.name;
      }
  index.sort((a, b) => collator.compare(a.guest.name, b.guest.name));
  const unseated = guests.filter((g) => !seated.has(g.id)).sort((a, b) => collator.compare(a.name, b.name));
  return { doc, tables, index, unseated, occupantNames };
}
