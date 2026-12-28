"use client";

import { useEffect, useMemo, useState } from "react";
import { Lock, LockOpen, Search, TriangleAlert, UserMinus, Wheat } from "lucide-react";
import type { PlanDoc, SeatableGuest, SeatStatus } from "@/lib/seating/types";
import { tableDisplayName, computeSeatPlacements } from "@/lib/seating/geometry";
import type { TableShape } from "@/lib/seating/types";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/menu";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/controls";
import { cn } from "@/lib/utils";

export function SeatPopover({
  seatId,
  anchor,
  onClose,
  doc,
  guests,
  seated,
  onAssign,
  onUnassign,
  onSeatPatch,
}: {
  seatId: string | null;
  anchor: { x: number; y: number } | null;
  onClose: () => void;
  doc: PlanDoc;
  guests: SeatableGuest[];
  seated: Set<string>;
  onAssign: (attendeeId: string, seatId: string) => void;
  onUnassign: (seatId: string) => void;
  onSeatPatch: (seatId: string, patch: { locked?: boolean; status?: SeatStatus; note?: string | null }) => void;
}) {
  const ctx = useMemo(() => {
    if (!seatId) return null;
    for (const o of doc.objects) {
      const seat = o.seats.find((s) => s.id === seatId);
      if (!seat) continue;
      const p = computeSeatPlacements(o.shape as TableShape, o.w, o.h, o.seatConfig ?? {}).find((x) => x.side === seat.side && x.index === seat.index);
      return { table: o, seat, number: p?.number ?? 0 };
    }
    return null;
  }, [doc, seatId]);
  const [q, setQ] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    setQ("");
    setReplacing(false);
    setNote(ctx?.seat.note ?? "");
  }, [seatId]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = !!ctx && !!anchor;
  const occupantId = seatId ? doc.assignments[seatId] : undefined;
  const occupant = guests.find((g) => g.id === occupantId);
  const needle = q.trim().toLocaleLowerCase("sl");
  const candidates = guests
    .filter((g) => g.id !== occupantId)
    .filter((g) => !needle || g.name.toLocaleLowerCase("sl").includes(needle) || g.invitationName.toLocaleLowerCase("sl").includes(needle))
    .sort((a, b) => Number(seated.has(a.id)) - Number(seated.has(b.id)) || a.name.localeCompare(b.name, "sl"))
    .slice(0, 60);

  return (
    <Popover open={open} onOpenChange={(o) => !o && onClose()}>
      <PopoverAnchor asChild>
        <div style={{ position: "fixed", left: anchor?.x ?? 0, top: anchor?.y ?? 0, width: 1, height: 1, pointerEvents: "none" }} />
      </PopoverAnchor>
      <PopoverContent side="right" align="center" sideOffset={14} collisionPadding={12} className="w-[min(320px,calc(100vw-24px))] p-0" onOpenAutoFocus={(e) => e.preventDefault()}>
        {ctx && (
          <div className="flex max-h-[min(560px,80vh)] flex-col">
            <div className="flex items-start justify-between gap-2 border-b border-line px-3.5 py-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">{tableDisplayName(ctx.table)}</div>
                <div className="text-[15px] font-semibold text-ink">Sedež {ctx.number}</div>
              </div>
              <Button
                variant={ctx.seat.locked ? "subtle" : "ghost"}
                size="sm"
                aria-pressed={ctx.seat.locked}
                onClick={() => onSeatPatch(ctx.seat.id, { locked: !ctx.seat.locked })}
                className="-mr-1"
              >
                {ctx.seat.locked ? <Lock /> : <LockOpen />}
                {ctx.seat.locked ? "Zaklenjen" : "Zakleni"}
              </Button>
            </div>

            {occupant && !replacing ? (
              <div className="border-b border-line px-3.5 py-3">
                <div className="text-[14px] font-medium text-ink">{occupant.name}</div>
                <div className="mt-0.5 text-[12px] text-ink-3">
                  {occupant.invitationName !== occupant.name ? `${occupant.invitationName} · ` : ""}
                  {occupant.status === "maybe" ? "Morda pride" : "Prihaja"}
                  {occupant.isChild ? " · otrok" : ""}
                  {occupant.groupName ? ` · ${occupant.groupName}` : ""}
                </div>
                {(occupant.dietary.length > 0 || occupant.allergies) && (
                  <div className="mt-2 space-y-1 text-[12px] text-ink-2">
                    {occupant.dietary.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <Wheat className="size-3.5 text-ink-3" /> {occupant.dietary.join(", ")}
                      </div>
                    )}
                    {occupant.allergies && (
                      <div className="flex items-center gap-1.5">
                        <TriangleAlert className="size-3.5 text-clay-500" /> {occupant.allergies}
                      </div>
                    )}
                  </div>
                )}
                <div className="mt-3 flex gap-2">
                  <Button variant="secondary" size="sm" disabled={ctx.seat.locked} onClick={() => onUnassign(ctx.seat.id)}>
                    <UserMinus /> Odstrani s sedeža
                  </Button>
                  <Button variant="ghost" size="sm" disabled={ctx.seat.locked} onClick={() => setReplacing(true)}>
                    Zamenjaj
                  </Button>
                </div>
                {ctx.seat.locked && <p className="mt-2 text-[11.5px] text-ink-3">Sedež je zaklenjen. Odklenite ga, če želite gosta premakniti.</p>}
              </div>
            ) : ctx.seat.status === "unavailable" ? (
              <p className="border-b border-line px-3.5 py-3 text-[12.5px] text-ink-2">Sedež ni na voljo. Spremenite stanje, če ga želite uporabiti.</p>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col border-b border-line">
                <div className="px-3.5 pt-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
                    <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={replacing ? "Koga posedem namesto …" : "Posedi gosta …"} className="h-8 pl-8 text-[13px]" />
                  </div>
                </div>
                <ul className="mt-2 min-h-0 flex-1 overflow-y-auto px-1.5 pb-2 scrollbar-thin" style={{ maxHeight: 240 }}>
                  {candidates.length === 0 ? (
                    <li className="px-2 py-3 text-center text-[12.5px] text-ink-3">{guests.length ? "Ni zadetkov." : "Še ni potrjenih gostov."}</li>
                  ) : (
                    candidates.map((g) => (
                      <li key={g.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onAssign(g.id, ctx.seat.id);
                            setReplacing(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-sunken"
                        >
                          <span className={cn("min-w-0 flex-1 truncate", seated.has(g.id) ? "text-ink-3" : "text-ink")}>{g.name}</span>
                          {g.status === "maybe" && <span className="rounded-xs bg-maybe-soft px-1 text-[10.5px] font-medium text-maybe">Morda</span>}
                          {seated.has(g.id) && <span className="text-[11px] text-ink-3">prestavi</span>}
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}

            <div className="space-y-3 px-3.5 py-3">
              <div>
                <div className="mb-1.5 text-[12px] text-ink-3">Stanje sedeža</div>
                <Segmented
                  size="sm"
                  value={ctx.seat.status}
                  onChange={(v) => onSeatPatch(ctx.seat.id, { status: v })}
                  className="w-full [&>button]:flex-1"
                  options={[
                    { value: "open", label: "Prost" },
                    { value: "reserved", label: "Rezerviran" },
                    { value: "unavailable", label: "Ni na voljo" },
                  ]}
                />
                {ctx.seat.status === "reserved" && <p className="mt-1.5 text-[11.5px] text-ink-3">Rezerviranih sedežev predlog razporeditve ne zapolni; gosta lahko posedete ročno.</p>}
              </div>
              <label className="block">
                <span className="mb-1 block text-[12px] text-ink-3">Opomba</span>
                <Input
                  value={note}
                  maxLength={200}
                  placeholder="npr. otroški stolček"
                  onChange={(e) => setNote(e.target.value)}
                  onBlur={() => note !== (ctx.seat.note ?? "") && onSeatPatch(ctx.seat.id, { note: note.trim() || null })}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  className="h-8 text-[13px]"
                />
              </label>
            </div>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
