/**
 * Seating suggestion. Proposes seats for guests who do not have one yet:
 *  - never changes an existing assignment, and only uses seats that are open, unlocked and empty;
 *  - keeps households and "together" pairs at one table, next to each other where possible;
 *  - honours table preferences and keeps "apart" pairs at different tables;
 *  - prefers tables where people from the same guest group already sit.
 * The result is a proposal the organizer previews and accepts (or discards) as one step.
 */
import { seatIndex, seatOfAttendee } from "./ops";
import { tableDisplayName } from "./geometry";
import type { PlanDoc, PlanObject, SeatableGuest } from "./types";

export type Suggestion = {
  assignments: Record<string, string>;
  placed: number;
  unplaced: string[];
  notes: string[];
};

class UnionFind {
  parent = new Map<string, string>();
  find(a: string): string {
    if (!this.parent.has(a)) this.parent.set(a, a);
    const p = this.parent.get(a)!;
    if (p === a) return a;
    const r = this.find(p);
    this.parent.set(a, r);
    return r;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }
}

export function suggestSeating(doc: PlanDoc, guests: SeatableGuest[], opts: { includeMaybe: boolean }): Suggestion {
  const notes: string[] = [];
  const bySeat = seatOfAttendee(doc);
  const idx = seatIndex(doc);
  const guestById = new Map(guests.map((g) => [g.id, g]));
  const candidates = guests.filter((g) => !bySeat.has(g.id) && (opts.includeMaybe || g.status === "yes"));
  const tables = doc.objects.filter((o) => o.kind === "table").sort((a, b) => (a.number ?? 0) - (b.number ?? 0));

  // Free seats per table, in seat order.
  const free = new Map<string, string[]>();
  for (const t of tables) {
    free.set(
      t.id,
      t.seats.filter((s) => s.status === "open" && !s.locked && !doc.assignments[s.id]).map((s) => s.id),
    );
  }

  // Where each person sits (existing + planned).
  const tableOfPerson = new Map<string, string>();
  for (const [aid, sid] of bySeat) {
    const t = idx.get(sid)?.obj;
    if (t) tableOfPerson.set(aid, t.id);
  }

  // Clusters: households + "together" rules.
  const uf = new UnionFind();
  const candidateIds = new Set(candidates.map((c) => c.id));
  for (const c of candidates) uf.find(c.id);
  const byInvitation = new Map<string, string[]>();
  for (const c of candidates) {
    const arr = byInvitation.get(c.invitationId) ?? [];
    arr.push(c.id);
    byInvitation.set(c.invitationId, arr);
  }
  for (const ids of byInvitation.values()) for (let i = 1; i < ids.length; i++) uf.union(ids[0], ids[i]);
  for (const r of doc.rules) {
    if (r.kind === "together" && r.otherAttendeeId && candidateIds.has(r.attendeeId) && candidateIds.has(r.otherAttendeeId)) uf.union(r.attendeeId, r.otherAttendeeId);
  }
  const clusters = new Map<string, string[]>();
  for (const c of candidates) {
    const root = uf.find(c.id);
    const arr = clusters.get(root) ?? [];
    arr.push(c.id);
    clusters.set(root, arr);
  }

  const apartPairs = doc.rules.filter((r) => r.kind === "apart" && r.otherAttendeeId);
  const tablePref = new Map(doc.rules.filter((r) => r.kind === "table" && r.tableId).map((r) => [r.attendeeId, r.tableId!]));

  function preferredTable(members: string[]): string | null {
    for (const m of members) if (tablePref.has(m)) return tablePref.get(m)!;
    for (const r of doc.rules) {
      if (r.kind !== "together" || !r.otherAttendeeId) continue;
      for (const m of members) {
        const other = r.attendeeId === m ? r.otherAttendeeId : r.otherAttendeeId === m ? r.attendeeId : null;
        if (other && tableOfPerson.has(other)) return tableOfPerson.get(other)!;
      }
    }
    // Household members already seated somewhere.
    const inv = guestById.get(members[0])?.invitationId;
    for (const g of guests) if (g.invitationId === inv && tableOfPerson.has(g.id)) return tableOfPerson.get(g.id)!;
    return null;
  }

  function forbidden(members: string[]) {
    const out = new Set<string>();
    for (const r of apartPairs) {
      for (const m of members) {
        const other = r.attendeeId === m ? r.otherAttendeeId! : r.otherAttendeeId === m ? r.attendeeId : null;
        if (other && tableOfPerson.has(other)) out.add(tableOfPerson.get(other)!);
      }
    }
    return out;
  }

  function groupAffinity(members: string[], tableId: string) {
    const groups = new Set(members.map((m) => guestById.get(m)?.groupId).filter(Boolean));
    if (!groups.size) return 0;
    let n = 0;
    for (const [aid, tid] of tableOfPerson) if (tid === tableId && groups.has(guestById.get(aid)?.groupId ?? null)) n++;
    return n;
  }

  /** Picks k seats on a table, preferring an unbroken run of neighbouring free seats. */
  function pickSeats(table: PlanObject, k: number): string[] {
    const list = free.get(table.id)!;
    if (list.length < k) return [];
    const order = table.seats.map((s) => s.id);
    const isFree = new Set(list);
    const n = order.length;
    const circular = true;
    let best: string[] | null = null;
    for (let start = 0; start < n; start++) {
      if (!isFree.has(order[start])) continue;
      const run: string[] = [];
      for (let j = 0; j < n && run.length < k; j++) {
        const i = start + j;
        if (!circular && i >= n) break;
        const sid = order[i % n];
        if (!isFree.has(sid)) break;
        run.push(sid);
      }
      if (run.length === k) {
        best = run;
        // Prefer a run that starts right after an occupied seat (keeps tables compact).
        const prev = order[(start - 1 + n) % n];
        if (!isFree.has(prev)) break;
      }
    }
    return best ?? list.slice(0, k);
  }

  const proposals: Record<string, string> = {};
  const unplaced: string[] = [];
  // Parties bound to a table (by a table rule or a "together" rule with someone already seated)
  // go first so their table still has room; then VIPs; then larger parties.
  const hasPreference = (members: string[]) => preferredTable(members) !== null;
  const sorted = [...clusters.values()]
    .map((m) => m.sort((a, b) => order(a) - order(b)))
    .map((m) => ({ m, pref: hasPreference(m) }))
    .sort((a, b) => {
      const pref = Number(b.pref) - Number(a.pref);
      const vip = Number(b.m.some((x) => guestById.get(x)?.isVip)) - Number(a.m.some((x) => guestById.get(x)?.isVip));
      return pref || vip || b.m.length - a.m.length;
    })
    .map((x) => x.m);

  function order(id: string) {
    const g = guestById.get(id)!;
    // Adults first within a household, children next to them.
    return (g.isChild ? 1 : 0) * 1000 + guests.indexOf(g);
  }

  function place(members: string[], table: PlanObject) {
    const seats = pickSeats(table, members.length);
    if (seats.length < members.length) return false;
    const f = free.get(table.id)!;
    members.forEach((m, i) => {
      proposals[seats[i]] = m;
      tableOfPerson.set(m, table.id);
      f.splice(f.indexOf(seats[i]), 1);
    });
    return true;
  }

  for (const members of sorted) {
    const banned = forbidden(members);
    const pref = preferredTable(members);
    const prefTable = pref ? tables.find((t) => t.id === pref) : undefined;
    if (prefTable && !banned.has(prefTable.id) && place(members, prefTable)) continue;
    if (prefTable && (free.get(prefTable.id)?.length ?? 0) < members.length) {
      notes.push(`Za mizo »${tableDisplayName(prefTable)}« ni bilo dovolj prostora za ${guestById.get(members[0])?.invitationName}.`);
    }
    const options = tables
      .filter((t) => !banned.has(t.id) && (free.get(t.id)?.length ?? 0) >= members.length)
      .map((t) => {
        const freeN = free.get(t.id)!.length;
        const used = t.seats.length - freeN;
        return { t, score: groupAffinity(members, t.id) * 100 + (used > 0 ? 20 : 0) - Math.abs(freeN - members.length) * 0.5 };
      })
      .sort((a, b) => b.score - a.score || (a.t.number ?? 0) - (b.t.number ?? 0));
    if (options.length && place(members, options[0].t)) continue;

    // The party does not fit at any single table: split it rather than leave people out.
    const rest = [...members];
    let split = false;
    while (rest.length) {
      const t = tables
        .filter((x) => !banned.has(x.id) && (free.get(x.id)?.length ?? 0) > 0)
        .sort((a, b) => free.get(b.id)!.length - free.get(a.id)!.length)[0];
      if (!t) break;
      const k = Math.min(rest.length, free.get(t.id)!.length);
      place(rest.splice(0, k), t);
      split = true;
    }
    if (split && members.length > 1) notes.push(`${guestById.get(members[0])?.invitationName}: skupina je razdeljena na več miz, ker nobena miza nima dovolj prostih sedežev.`);
    unplaced.push(...rest);
  }

  if (unplaced.length) {
    const n = unplaced.length;
    const pr = new Intl.PluralRules("sl").select(n);
    const phrase = pr === "one" ? "ostane 1 oseba" : pr === "two" ? "ostaneta 2 osebi" : pr === "few" ? `ostanejo ${n} osebe` : `ostane ${n} oseb`;
    notes.push(`Brez sedeža ${phrase}: dodajte mize ali sedeže.`);
  }
  return { assignments: proposals, placed: Object.keys(proposals).length, unplaced, notes };
}
