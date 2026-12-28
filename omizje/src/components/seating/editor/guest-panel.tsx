"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Crown, GripVertical, Lock, Search, TriangleAlert, Wheat, X, LocateFixed, Users } from "lucide-react";
import type { SeatableGuest } from "@/lib/seating/types";
import { groupColor } from "@/lib/constants";
import { countLabel } from "@/lib/format";
import { Input, NativeSelect } from "@/components/ui/input";
import { Segmented } from "@/components/ui/controls";
import { Tooltip } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import type { DragPayload } from "./use-guest-drag";

export type SeatInfo = { seatId: string; tableName: string; number: number; locked: boolean };

type Household = { invitationId: string; name: string; status: "yes" | "maybe"; isVip: boolean; groupId: string | null; groupName: string | null; groupColor: string | null; members: SeatableGuest[] };

export function GuestPanel({
  guests,
  seatInfo,
  pendingInvitations,
  eventId,
  onDragStart,
  onLocate,
  onUnassign,
  armed,
  onArm,
  query,
  onQueryChange,
  dropActive,
  compact,
}: {
  guests: SeatableGuest[];
  seatInfo: Map<string, SeatInfo>;
  pendingInvitations: number;
  eventId: string;
  onDragStart: (p: DragPayload, x: number, y: number) => void;
  onLocate: (attendeeId: string) => void;
  onUnassign: (attendeeId: string) => void;
  armed: string[] | null;
  onArm: (ids: string[], label: string) => void;
  query: string;
  onQueryChange: (q: string) => void;
  dropActive: boolean;
  compact?: boolean;
}) {
  const [filter, setFilter] = useState<"unseated" | "all">("unseated");
  const [group, setGroup] = useState<string>("");

  const households = useMemo(() => {
    const map = new Map<string, Household>();
    for (const g of guests) {
      let h = map.get(g.invitationId);
      if (!h) {
        h = { invitationId: g.invitationId, name: g.invitationName, status: g.status, isVip: g.isVip, groupId: g.groupId, groupName: g.groupName, groupColor: g.groupColor, members: [] };
        map.set(g.invitationId, h);
      }
      h.members.push(g);
    }
    return [...map.values()];
  }, [guests]);

  const groups = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    for (const g of guests) if (g.groupId && g.groupName) m.set(g.groupId, { id: g.groupId, name: g.groupName });
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "sl"));
  }, [guests]);

  const seatedCount = guests.filter((g) => seatInfo.has(g.id)).length;
  const unseatedCount = guests.length - seatedCount;
  const q = query.trim().toLocaleLowerCase("sl");
  const armedSet = new Set(armed ?? []);

  const visible = households
    .filter((h) => !group || h.groupId === group)
    .map((h) => {
      let members = h.members;
      if (q) members = members.filter((m) => m.name.toLocaleLowerCase("sl").includes(q) || h.name.toLocaleLowerCase("sl").includes(q));
      if (filter === "unseated") members = members.filter((m) => !seatInfo.has(m.id));
      return { ...h, visibleMembers: members };
    })
    .filter((h) => h.visibleMembers.length > 0);

  return (
    <div data-guest-panel className={cn("flex min-h-0 flex-1 flex-col transition-colors", dropActive && "bg-pine-50")}>
      <div className="space-y-2.5 border-b border-line px-3 pb-3 pt-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input value={query} onChange={(e) => onQueryChange(e.target.value)} placeholder="Poišči gosta" className="h-8 pl-8 text-[13px]" aria-label="Poišči gosta" />
        </div>
        <div className="flex items-center gap-2">
          <Segmented
            size="sm"
            value={filter}
            onChange={setFilter}
            className="flex-1 [&>button]:flex-1"
            options={[
              { value: "unseated", label: `Brez sedeža ${unseatedCount}` },
              { value: "all", label: `Vsi ${guests.length}` },
            ]}
          />
        </div>
        {groups.length > 0 && (
          <NativeSelect value={group} onChange={(e) => setGroup(e.target.value)} className="h-8 text-[13px]" aria-label="Skupina">
            <option value="">Vse skupine</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        {guests.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <Users className="mx-auto size-6 text-ink-3" />
            <p className="mt-3 text-[13px] font-medium text-ink">Še ni potrjenih gostov</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">Ko bodo gostje potrdili udeležbo, jih boste tukaj lahko razporedili po mizah.</p>
            <Link href={`/dogodki/${eventId}/gostje`} className="mt-3 inline-block text-[12.5px] font-medium text-pine-700 hover:underline">
              Na seznam gostov
            </Link>
          </div>
        ) : visible.length === 0 ? (
          <div className="px-4 py-10 text-center text-[12.5px] text-ink-3">
            {filter === "unseated" && !q && !group ? (
              <>
                <p className="text-[13px] font-medium text-ink">Vsi gostje imajo sedež</p>
                <p className="mt-1">Za pregled vseh izberite »Vsi«.</p>
              </>
            ) : (
              "Ni gostov, ki bi ustrezali iskanju."
            )}
          </div>
        ) : (
          <ul className="py-1.5">
            {visible.map((h) => {
              const multi = h.members.length > 1;
              const unseatedMembers = h.members.filter((m) => !seatInfo.has(m.id));
              const color = h.groupColor ? groupColor(h.groupColor) : null;
              const partyPayload: DragPayload = { attendeeIds: (unseatedMembers.length ? unseatedMembers : h.members).map((m) => m.id), label: h.name, fromSeat: null };
              return (
                <li key={h.invitationId} className="px-1.5">
                  {multi && (
                    <DragRow
                      onDragStart={(x, y) => onDragStart(partyPayload, x, y)}
                      onClick={() => onArm(partyPayload.attendeeIds, h.name)}
                      armed={partyPayload.attendeeIds.every((id) => armedSet.has(id)) && armedSet.size === partyPayload.attendeeIds.length}
                      className="mt-1.5"
                      title="Povlecite na sedež, da posedete vse skupaj"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        {color && <span className="size-2 shrink-0 rounded-full" style={{ background: color.dot }} />}
                        <span className="truncate text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-2">{h.name}</span>
                        {h.isVip && <Crown className="size-3 shrink-0 text-clay-500" aria-label="VIP" />}
                        {h.status === "maybe" && <span className="shrink-0 rounded-xs bg-maybe-soft px-1 text-[10.5px] font-medium text-maybe">Morda</span>}
                      </div>
                      <span className="shrink-0 text-[11px] tabular text-ink-3">
                        {h.members.length - unseatedMembers.length}/{h.members.length}
                      </span>
                    </DragRow>
                  )}
                  <ul>
                    {h.visibleMembers.map((m) => {
                      const info = seatInfo.get(m.id);
                      const payload: DragPayload = { attendeeIds: [m.id], label: m.name, fromSeat: info?.seatId ?? null };
                      return (
                        <li key={m.id}>
                          <DragRow
                            onDragStart={(x, y) => (info?.locked ? undefined : onDragStart(payload, x, y))}
                            onClick={() => (info ? onLocate(m.id) : onArm([m.id], m.name))}
                            armed={armedSet.has(m.id) && armedSet.size === 1}
                            indent={multi}
                            title={info ? "Kliknite za prikaz na načrtu ali povlecite na drug sedež" : "Povlecite na sedež ali kliknite in nato izberite sedež"}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                {!multi && color && <span className="size-2 shrink-0 rounded-full" style={{ background: color.dot }} />}
                                <span className={cn("truncate text-[13.5px]", info ? "text-ink-2" : "font-medium text-ink")}>{m.name}</span>
                                {!multi && m.isVip && <Crown className="size-3 shrink-0 text-clay-500" aria-label="VIP" />}
                                {m.isChild && <span className="shrink-0 rounded-xs bg-sunken px-1 text-[10.5px] text-ink-2">otrok</span>}
                                {!multi && m.status === "maybe" && <span className="shrink-0 rounded-xs bg-maybe-soft px-1 text-[10.5px] font-medium text-maybe">Morda</span>}
                                {m.dietary.length > 0 && (
                                  <Tooltip content={m.dietary.join(", ")}>
                                    <Wheat className="size-3 shrink-0 text-ink-3" aria-label={`Prehrana: ${m.dietary.join(", ")}`} />
                                  </Tooltip>
                                )}
                                {m.allergies && (
                                  <Tooltip content={`Alergije: ${m.allergies}`}>
                                    <TriangleAlert className="size-3 shrink-0 text-clay-500" aria-label={`Alergije: ${m.allergies}`} />
                                  </Tooltip>
                                )}
                              </div>
                              {info && (
                                <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-ink-3">
                                  {info.locked && <Lock className="size-3" />}
                                  {info.tableName} · sedež {info.number}
                                </div>
                              )}
                            </div>
                            {info && !compact && (
                              <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                                <IconBtn label="Pokaži na načrtu" onClick={() => onLocate(m.id)}>
                                  <LocateFixed />
                                </IconBtn>
                                {!info.locked && (
                                  <IconBtn label="Odstrani s sedeža" onClick={() => onUnassign(m.id)}>
                                    <X />
                                  </IconBtn>
                                )}
                              </div>
                            )}
                          </DragRow>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-line px-3 py-2.5 text-[12px] leading-snug text-ink-3">
        {dropActive ? (
          <span className="font-medium text-pine-700">Spustite tukaj, da gosta odstranite s sedeža.</span>
        ) : (
          <>
            {countLabel(seatedCount, ["oseba ima", "osebi imata", "osebe imajo", "oseb ima"])} sedež
            {pendingInvitations > 0 && (
              <>
                {" · "}
                <Link href={`/dogodki/${eventId}/gostje?status=pending`} className="text-ink-2 underline-offset-2 hover:underline">
                  {countLabel(pendingInvitations, ["vabilo", "vabili", "vabila", "vabil"])} brez odgovora
                </Link>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        className="grid size-6 place-items-center rounded-sm text-ink-3 hover:bg-line hover:text-ink [&_svg]:size-3.5"
      >
        {children}
      </button>
    </Tooltip>
  );
}

/** A row that starts a drag after a small movement (mouse) or from its grip (touch). */
function DragRow({
  children,
  onDragStart,
  onClick,
  armed,
  indent,
  className,
  title,
}: {
  children: React.ReactNode;
  onDragStart: (x: number, y: number) => void;
  onClick: () => void;
  armed?: boolean;
  indent?: boolean;
  className?: string;
  title?: string;
}) {
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const fromGrip = !!(e.target as Element).closest("[data-grip]");
    if (e.pointerType === "touch") {
      if (!fromGrip) return; // let the list scroll
      e.preventDefault();
      onDragStart(e.clientX, e.clientY);
      return;
    }
    if (!(e.target as Element).closest("button")) e.preventDefault(); // no text selection while dragging
    const sx = e.clientX;
    const sy = e.clientY;
    const pid = e.pointerId;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 5) {
        cleanup();
        onDragStart(ev.clientX, ev.clientY);
      }
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", cleanup);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", cleanup);
  };
  return (
    <div
      role="button"
      tabIndex={0}
      title={title}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        "group flex cursor-grab select-none items-center gap-1 rounded-md py-1.5 pr-1.5 outline-none transition-colors hover:bg-sunken focus-visible:ring-2 focus-visible:ring-pine-500 active:cursor-grabbing",
        indent ? "pl-3" : "pl-0.5",
        armed && "bg-clay-50 ring-1 ring-clay-200 hover:bg-clay-50",
        className,
      )}
    >
      <span data-grip className="grid w-5 shrink-0 touch-none place-items-center self-stretch text-ink-3/60 group-hover:text-ink-3">
        <GripVertical className="size-3.5" />
      </span>
      {children}
    </div>
  );
}
