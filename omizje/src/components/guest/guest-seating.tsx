"use client";

import { useMemo, useState } from "react";
import { Armchair, Search } from "lucide-react";
import type { GuestSeatingView } from "@/server/guest";
import { PlanViewer } from "@/components/seating/plan-viewer";
import { Input } from "@/components/ui/input";
import { seatNumbers, tableDisplayName } from "@/lib/seating/geometry";
import { compareSl } from "@/lib/utils";

export function GuestSeating({ seating }: { seating: GuestSeatingView }) {
  const [q, setQ] = useState("");
  const highlight = useMemo(() => new Set(seating.mine.map((m) => m.seatId)), [seating.mine]);
  const occupants = useMemo(
    () => Object.fromEntries(Object.entries(seating.occupants).map(([k, name]) => [k, { name, color: highlight.has(k) ? "#f5e0d3" : "#e3ede7" }])),
    [seating.occupants, highlight],
  );
  // Alphabetical "where do I sit" list (only names the organizer chose to publish).
  const directory = useMemo(() => {
    const rows: { name: string; table: string; seat: number }[] = [];
    for (const o of seating.objects) {
      if (o.kind !== "table") continue;
      const nums = seatNumbers(o);
      for (const s of o.seats) {
        const n = seating.occupants[s.id];
        if (n) rows.push({ name: n, table: tableDisplayName(o), seat: nums.get(s.id) ?? 0 });
      }
    }
    return rows.sort((a, b) => compareSl(a.name, b.name));
  }, [seating]);
  const needle = fold(q.trim());
  const results = needle.length >= 2 ? directory.filter((r) => fold(r.name).includes(needle)).slice(0, 8) : [];
  // Only offer a search when the organizer published other guests' names too.
  const searchable = directory.length > seating.mine.length;

  return (
    <div className="flex flex-col gap-4">
      {seating.mine.length > 0 ? (
        <div className="flex flex-col gap-2">
          {seating.mine.map((m) => (
            <div key={m.seatId} className="flex items-center gap-3 rounded-lg border border-clay-200 bg-clay-50/70 px-4 py-3">
              <Armchair className="size-5 text-clay-600" />
              <div className="text-sm">
                <span className="font-semibold">{m.attendeeName}</span>
                <span className="text-ink-2"> · {m.table}, sedež {m.seatNumber}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-ink-2">Sedeži še niso dodeljeni. Ko jih organizator razporedi, bo vaše mesto označeno tukaj.</p>
      )}
      <PlanViewer room={seating.room} objects={seating.objects} occupants={occupants} highlight={highlight} focus={highlight} className="h-[min(70vh,520px)]" />
      {searchable && (
        <div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Poiščite gosta po imenu" className="h-10 pl-9" aria-label="Iskanje gosta" />
          </div>
          {results.length > 0 && (
            <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
              {results.map((r, i) => (
                <li key={i} className="flex justify-between px-4 py-2 text-sm">
                  <span className="font-medium">{r.name}</span>
                  <span className="text-ink-2">
                    {r.table}, sedež {r.seat}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {q.trim().length >= 2 && results.length === 0 && <p className="mt-2 text-sm text-ink-3">Ni zadetkov.</p>}
        </div>
      )}
    </div>
  );
}

/** Case- and diacritic-insensitive matching ("ursk" finds "Urška"). */
function fold(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
