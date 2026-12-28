"use client";

import { useEffect, useState } from "react";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  BringToFront,
  Copy,
  Lock,
  LockOpen,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  SendToBack,
  Trash2,
} from "lucide-react";
import { minimumTableSize, seatCountOf, tableDisplayName, computeSeatPlacements } from "@/lib/seating/geometry";
import { alignObjects, bringToFront, sendToBack, updateObject, type AlignMode, type ObjectPatch } from "@/lib/seating/ops";
import type { PlanDoc, PlanObject, SeatableGuest, SeatConfig, TableShape } from "@/lib/seating/types";
import { ELEMENT_SHAPES, TABLE_SHAPES, TABLE_STYLES, shapeLabel } from "@/lib/seating/types";
import { countLabel, PEOPLE, SEATS, TABLES } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Segmented, Switch } from "@/components/ui/controls";
import { Tooltip } from "@/components/ui/menu";
import { TABLE_STYLE_PAINT } from "../plan-render";
import { cn } from "@/lib/utils";

type Commit = (fn: (d: PlanDoc) => PlanDoc) => void;

export function Inspector({
  doc,
  selection,
  guestsById,
  commit,
  onSelect,
  onDelete,
  onDuplicate,
  onReleased,
  onSeatOpen,
  labelRef,
  readOnly,
  stats,
}: {
  doc: PlanDoc;
  selection: Set<string>;
  guestsById: Map<string, SeatableGuest>;
  commit: Commit;
  onSelect: (s: Set<string>, focus?: boolean) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onReleased: (attendeeIds: string[]) => void;
  onSeatOpen: (seatId: string) => void;
  labelRef: React.RefObject<HTMLInputElement | null>;
  readOnly: boolean;
  stats: { tables: number; seats: number; seated: number; unseated: number; free: number };
}) {
  const selected = doc.objects.filter((o) => selection.has(o.id));
  const patch = (id: string, p: ObjectPatch) =>
    commit((d) => {
      const r = updateObject(d, id, p);
      if (r.released.length) onReleased(r.released);
      return r.doc;
    });

  if (selected.length === 0) return <PlanPanel doc={doc} commit={commit} onSelect={onSelect} stats={stats} readOnly={readOnly} />;
  if (selected.length > 1) return <MultiPanel doc={doc} objs={selected} commit={commit} onDelete={onDelete} onDuplicate={onDuplicate} readOnly={readOnly} />;
  const obj = selected[0];
  const disabled = readOnly;
  const isTable = obj.kind === "table";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">{shapeLabel(obj.shape)}</div>
          <div className="truncate text-[15px] font-semibold text-ink">{isTable ? tableDisplayName(obj) : obj.label || shapeLabel(obj.shape)}</div>
        </div>
        {!disabled && (
          <Tooltip content={obj.locked ? "Odkleni postavitev" : "Zakleni postavitev"} shortcut="L">
            <Button variant={obj.locked ? "subtle" : "ghost"} size="icon-sm" aria-pressed={obj.locked} aria-label={obj.locked ? "Odkleni postavitev" : "Zakleni postavitev"} onClick={() => patch(obj.id, { locked: !obj.locked })}>
              {obj.locked ? <Lock /> : <LockOpen />}
            </Button>
          </Tooltip>
        )}
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 scrollbar-thin">
        {obj.locked && !disabled && <p className="rounded-md bg-sunken px-3 py-2 text-[12.5px] text-ink-2">Postavitev je zaklenjena: elementa ni mogoče premikati, vrteti ali mu spreminjati velikosti.</p>}
        {isTable ? (
          <TableFields obj={obj} patch={patch} labelRef={labelRef} disabled={disabled} />
        ) : (
          <ElementFields obj={obj} patch={patch} labelRef={labelRef} disabled={disabled} />
        )}
        {isTable && <SeatList obj={obj} doc={doc} guestsById={guestsById} onSeatOpen={onSeatOpen} commit={commit} disabled={disabled} />}
      </div>
      {!disabled && (
        <div className="flex items-center gap-1 border-t border-line px-3 py-2.5">
          <Tooltip content="Podvoji" shortcut="Ctrl D">
            <Button variant="ghost" size="icon-sm" aria-label="Podvoji" onClick={onDuplicate}>
              <Copy />
            </Button>
          </Tooltip>
          <Tooltip content="Postavi v ospredje">
            <Button variant="ghost" size="icon-sm" aria-label="Postavi v ospredje" onClick={() => commit((d) => bringToFront(d, selection))}>
              <BringToFront />
            </Button>
          </Tooltip>
          <Tooltip content="Postavi v ozadje">
            <Button variant="ghost" size="icon-sm" aria-label="Postavi v ozadje" onClick={() => commit((d) => sendToBack(d, selection))}>
              <SendToBack />
            </Button>
          </Tooltip>
          <div className="flex-1" />
          <Button variant="danger-ghost" size="sm" onClick={onDelete}>
            <Trash2 /> Izbriši
          </Button>
        </div>
      )}
    </div>
  );
}

/* ───────────── Tables ───────────── */

const AROUND: TableShape[] = ["round", "oval", "halfround"];

function TableFields({ obj, patch, labelRef, disabled }: { obj: PlanObject; patch: (id: string, p: ObjectPatch) => void; labelRef: React.RefObject<HTMLInputElement | null>; disabled: boolean }) {
  const shape = obj.shape as TableShape;
  const cfg = obj.seatConfig ?? {};
  const around = AROUND.includes(shape);
  const total = seatCountOf(obj);
  const min = minimumTableSize(shape, cfg);
  const setCfg = (c: SeatConfig) => patch(obj.id, { seatConfig: c });

  return (
    <>
      <Section title="Ime">
        <div className="grid grid-cols-[1fr_76px] gap-2">
          <TextField
            inputRef={labelRef}
            value={obj.label}
            placeholder={obj.number != null ? `Miza ${obj.number}` : "Ime mize"}
            onCommit={(v) => patch(obj.id, { label: v.slice(0, 60) })}
            aria-label="Ime mize"
            disabled={disabled}
          />
          <NumberField value={obj.number ?? 0} min={0} max={9999} onCommit={(v) => patch(obj.id, { number: v || null })} aria-label="Številka mize" prefix="#" disabled={disabled} />
        </div>
        <p className="mt-1.5 text-[11.5px] text-ink-3">Brez imena se miza prikaže kot »Miza {obj.number ?? "…"}«.</p>
      </Section>

      <Section title="Oblika">
        <div className="grid grid-cols-3 gap-1.5">
          {TABLE_SHAPES.map((s) => (
            <button
              key={s.value}
              type="button"
              disabled={disabled}
              aria-pressed={shape === s.value}
              onClick={() => patch(obj.id, { shape: s.value })}
              className={cn(
                "flex flex-col items-center gap-1 rounded-md border px-1 py-2 text-[11px] text-ink-2 transition-colors disabled:opacity-50",
                shape === s.value ? "border-pine-600 bg-pine-50 text-pine-800" : "border-line hover:border-line-strong hover:bg-sunken",
              )}
            >
              <ShapeIcon shape={s.value} />
              {s.label.replace(" miza", "").replace("Dolga ", "")}
            </button>
          ))}
        </div>
      </Section>

      <Section title={`Sedeži · ${total}`}>
        {around ? (
          <Stepper label="Število sedežev" value={cfg.count ?? 0} min={0} max={shape === "halfround" ? 12 : 30} onChange={(v) => setCfg({ count: v })} disabled={disabled} />
        ) : (
          <div className="space-y-1.5">
            {(["top", "bottom", "left", "right"] as const).map((side) => (
              <Stepper
                key={side}
                label={{ top: "Zgornja stran", bottom: "Spodnja stran", left: "Leva stran", right: "Desna stran" }[side]}
                value={cfg[side] ?? 0}
                min={0}
                max={30}
                onChange={(v) => setCfg({ ...cfg, [side]: v })}
                disabled={disabled}
              />
            ))}
          </div>
        )}
        <p className="mt-2 text-[11.5px] leading-snug text-ink-3">Sedeži so oštevilčeni v smeri urinega kazalca. Če jih dodate, se miza po potrebi poveča.</p>
      </Section>

      <Section title="Mere in položaj">
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Širina" unit="cm" value={obj.w} min={min.w} max={2000} onCommit={(v) => patch(obj.id, { w: v })} disabled={disabled || obj.locked} />
          <NumberField label={shape === "round" ? "Premer" : "Globina"} unit="cm" value={obj.h} min={min.h} max={2000} onCommit={(v) => patch(obj.id, { h: v })} disabled={disabled || obj.locked || shape === "round"} />
        </div>
        {(obj.w > min.w + 1 || obj.h > min.h + 1) && !obj.locked && !disabled && (
          <button type="button" onClick={() => patch(obj.id, { w: min.w, h: min.h })} className="mt-1.5 text-[12px] font-medium text-pine-700 hover:underline">
            Prilagodi velikost številu sedežev ({min.w} × {min.h} cm)
          </button>
        )}
        <RotationField obj={obj} patch={patch} disabled={disabled || obj.locked} />
      </Section>

      <Section title="Videz">
        <div className="flex gap-2">
          {TABLE_STYLES.map((s) => {
            const p = TABLE_STYLE_PAINT[s.value];
            return (
              <Tooltip key={s.value} content={s.label}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={s.label}
                  aria-pressed={obj.style === s.value}
                  onClick={() => patch(obj.id, { style: s.value })}
                  className={cn("size-8 rounded-full border-2 transition-shadow", obj.style === s.value ? "border-pine-700 shadow-[0_0_0_2px_#fff_inset]" : "border-line")}
                  style={{ background: p.fill, outline: `1.5px solid ${p.stroke}`, outlineOffset: -5 }}
                />
              </Tooltip>
            );
          })}
        </div>
      </Section>
    </>
  );
}

function SeatList({ obj, doc, guestsById, onSeatOpen, commit, disabled }: { obj: PlanObject; doc: PlanDoc; guestsById: Map<string, SeatableGuest>; onSeatOpen: (id: string) => void; commit: Commit; disabled: boolean }) {
  const placements = computeSeatPlacements(obj.shape as TableShape, obj.w, obj.h, obj.seatConfig ?? {});
  const num = new Map(placements.map((p) => [`${p.side}:${p.index}`, p.number]));
  const seats = obj.seats.map((s) => ({ s, n: num.get(`${s.side}:${s.index}`) ?? 0 })).sort((a, b) => a.n - b.n);
  const occupied = seats.filter(({ s }) => doc.assignments[s.id]);
  const unlockedOccupied = occupied.filter(({ s }) => !s.locked);
  if (!seats.length) return null;
  return (
    <Section title={`Razporeditev · ${occupied.length}/${seats.filter(({ s }) => s.status !== "unavailable").length}`}>
      <ul className="divide-y divide-line rounded-md border border-line">
        {seats.map(({ s, n }) => {
          const g = guestsById.get(doc.assignments[s.id] ?? "");
          return (
            <li key={s.id}>
              <button type="button" onClick={() => onSeatOpen(s.id)} className="flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px] hover:bg-sunken">
                <span className="w-5 shrink-0 text-right text-[11.5px] tabular text-ink-3">{n}</span>
                <span className={cn("min-w-0 flex-1 truncate", g ? "text-ink" : "text-ink-3")}>
                  {g ? g.name : s.status === "unavailable" ? "Ni na voljo" : s.status === "reserved" ? "Rezervirano" : "Prosto"}
                </span>
                {s.note && <span className="max-w-[90px] truncate text-[11px] text-ink-3">{s.note}</span>}
                {s.locked && <Lock className="size-3 shrink-0 text-ink-3" aria-label="Zaklenjen sedež" />}
              </button>
            </li>
          );
        })}
      </ul>
      {!disabled && occupied.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          <button
            type="button"
            className="text-[12px] font-medium text-pine-700 hover:underline"
            onClick={() => {
              const allLocked = occupied.every(({ s }) => s.locked);
              commit((d) => ({
                ...d,
                objects: d.objects.map((o) => (o.id === obj.id ? { ...o, seats: o.seats.map((s) => (d.assignments[s.id] ? { ...s, locked: !allLocked } : s)) } : o)),
              }));
            }}
          >
            {occupied.every(({ s }) => s.locked) ? "Odkleni zasedene sedeže" : "Zakleni zasedene sedeže"}
          </button>
          {unlockedOccupied.length > 0 && (
            <button
              type="button"
              className="text-[12px] font-medium text-no hover:underline"
              onClick={() =>
                commit((d) => {
                  const a = { ...d.assignments };
                  for (const { s } of unlockedOccupied) delete a[s.id];
                  return { ...d, assignments: a };
                })
              }
            >
              Sprosti {countLabel(unlockedOccupied.length, ["sedež", "sedeža", "sedeže", "sedežev"])}
            </button>
          )}
        </div>
      )}
    </Section>
  );
}

/* ───────────── Elements ───────────── */

function ElementFields({ obj, patch, labelRef, disabled }: { obj: PlanObject; patch: (id: string, p: ObjectPatch) => void; labelRef: React.RefObject<HTMLInputElement | null>; disabled: boolean }) {
  return (
    <>
      <Section title="Oznaka">
        <TextField inputRef={labelRef} value={obj.label} placeholder={shapeLabel(obj.shape)} onCommit={(v) => patch(obj.id, { label: v.slice(0, 60) })} aria-label="Oznaka elementa" disabled={disabled} />
      </Section>
      <Section title="Vrsta">
        <NativeSelect value={obj.shape} onChange={(e) => patch(obj.id, { shape: e.target.value as PlanObject["shape"] })} disabled={disabled} aria-label="Vrsta elementa" className="h-9">
          {ELEMENT_SHAPES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </NativeSelect>
        {(obj.shape === "door" || obj.shape === "window" || obj.shape === "entrance") && <p className="mt-1.5 text-[11.5px] text-ink-3">Ob premikanju se pripne na najbližjo steno. Držite Alt za prosto postavitev.</p>}
      </Section>
      <Section title="Mere in položaj">
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Širina" unit="cm" value={obj.w} min={10} max={10000} onCommit={(v) => patch(obj.id, { w: v })} disabled={disabled || obj.locked} />
          <NumberField label="Globina" unit="cm" value={obj.h} min={10} max={10000} onCommit={(v) => patch(obj.id, { h: v })} disabled={disabled || obj.locked} />
        </div>
        <RotationField obj={obj} patch={patch} disabled={disabled || obj.locked} />
      </Section>
    </>
  );
}

function RotationField({ obj, patch, disabled }: { obj: PlanObject; patch: (id: string, p: ObjectPatch) => void; disabled: boolean }) {
  return (
    <div className="mt-2 flex items-end gap-2">
      <NumberField label="Zasuk" unit="°" value={Math.round(obj.rotation)} min={0} max={359} onCommit={(v) => patch(obj.id, { rotation: v })} disabled={disabled} className="flex-1" />
      <Tooltip content="Zavrti za 15° v levo" shortcut="Shift R">
        <Button variant="secondary" size="icon" aria-label="Zavrti v levo" disabled={disabled} onClick={() => patch(obj.id, { rotation: obj.rotation - 15 })}>
          <RotateCcw />
        </Button>
      </Tooltip>
      <Tooltip content="Zavrti za 15° v desno" shortcut="R">
        <Button variant="secondary" size="icon" aria-label="Zavrti v desno" disabled={disabled} onClick={() => patch(obj.id, { rotation: obj.rotation + 15 })}>
          <RotateCw />
        </Button>
      </Tooltip>
    </div>
  );
}

/* ───────────── Multiple selection ───────────── */

function MultiPanel({ doc, objs, commit, onDelete, onDuplicate, readOnly }: { doc: PlanDoc; objs: PlanObject[]; commit: Commit; onDelete: () => void; onDuplicate: () => void; readOnly: boolean }) {
  const ids = new Set(objs.map((o) => o.id));
  const tables = objs.filter((o) => o.kind === "table");
  const seats = tables.reduce((n, t) => n + t.seats.filter((s) => s.status !== "unavailable").length, 0);
  const seated = tables.reduce((n, t) => n + t.seats.filter((s) => doc.assignments[s.id]).length, 0);
  const allLocked = objs.every((o) => o.locked);
  const align = (m: AlignMode) => commit((d) => alignObjects(d, ids, m));
  const btns: { m: AlignMode; label: string; icon: React.ReactNode }[] = [
    { m: "left", label: "Poravnaj levo", icon: <AlignStartVertical /> },
    { m: "centerX", label: "Poravnaj na sredino (vodoravno)", icon: <AlignCenterVertical /> },
    { m: "right", label: "Poravnaj desno", icon: <AlignEndVertical /> },
    { m: "top", label: "Poravnaj zgoraj", icon: <AlignStartHorizontal /> },
    { m: "centerY", label: "Poravnaj na sredino (navpično)", icon: <AlignCenterHorizontal /> },
    { m: "bottom", label: "Poravnaj spodaj", icon: <AlignEndHorizontal /> },
    { m: "distributeX", label: "Enakomerno razporedi vodoravno", icon: <AlignHorizontalDistributeCenter /> },
    { m: "distributeY", label: "Enakomerno razporedi navpično", icon: <AlignVerticalDistributeCenter /> },
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line px-4 py-3">
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">Izbor</div>
        <div className="text-[15px] font-semibold text-ink">Izbranih elementov: {objs.length}</div>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {tables.length > 0 && (
          <p className="text-[13px] text-ink-2">
            {countLabel(tables.length, TABLES)} · {countLabel(seats, SEATS)} · {countLabel(seated, ["posedena oseba", "posedeni osebi", "posedene osebe", "posedenih oseb"])}
          </p>
        )}
        {!readOnly && (
          <Section title="Poravnava">
            <div className="grid grid-cols-6 gap-1">
              {btns.slice(0, 6).map((b) => (
                <Tooltip key={b.m} content={b.label}>
                  <Button variant="secondary" size="icon-sm" aria-label={b.label} onClick={() => align(b.m)} className="w-full">
                    {b.icon}
                  </Button>
                </Tooltip>
              ))}
            </div>
            {objs.length > 2 && (
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {btns.slice(6).map((b) => (
                  <Button key={b.m} variant="secondary" size="sm" onClick={() => align(b.m)} className="justify-start">
                    {b.icon} {b.m === "distributeX" ? "Razmak vodoravno" : "Razmak navpično"}
                  </Button>
                ))}
              </div>
            )}
          </Section>
        )}
      </div>
      {!readOnly && (
        <div className="flex items-center gap-1 border-t border-line px-3 py-2.5">
          <Tooltip content={allLocked ? "Odkleni vse" : "Zakleni vse"} shortcut="L">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={allLocked ? "Odkleni vse" : "Zakleni vse"}
              onClick={() => commit((d) => ({ ...d, objects: d.objects.map((o) => (ids.has(o.id) ? { ...o, locked: !allLocked } : o)) }))}
            >
              {allLocked ? <Lock /> : <LockOpen />}
            </Button>
          </Tooltip>
          <Tooltip content="Podvoji" shortcut="Ctrl D">
            <Button variant="ghost" size="icon-sm" aria-label="Podvoji" onClick={onDuplicate}>
              <Copy />
            </Button>
          </Tooltip>
          <div className="flex-1" />
          <Button variant="danger-ghost" size="sm" onClick={onDelete}>
            <Trash2 /> Izbriši
          </Button>
        </div>
      )}
    </div>
  );
}

/* ───────────── Nothing selected: plan overview ───────────── */

function PlanPanel({ doc, commit, onSelect, stats, readOnly }: { doc: PlanDoc; commit: Commit; onSelect: (s: Set<string>, focus?: boolean) => void; stats: { tables: number; seats: number; seated: number; unseated: number; free: number }; readOnly: boolean }) {
  const tables = doc.objects
    .filter((o) => o.kind === "table")
    .sort((a, b) => (a.number ?? 9999) - (b.number ?? 9999) || tableDisplayName(a).localeCompare(tableDisplayName(b), "sl"));
  const setRoom = (p: Partial<PlanDoc["room"]>) => commit((d) => ({ ...d, room: { ...d.room, ...p } }));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line px-4 py-3">
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">Načrt</div>
        <div className="text-[15px] font-semibold text-ink">Prostor in pregled</div>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 scrollbar-thin">
        <dl className="grid grid-cols-2 gap-2">
          <Stat label="Mize" value={stats.tables} />
          <Stat label="Sedeži" value={stats.seats} />
          <Stat label="Posedeni" value={stats.seated} />
          <Stat label="Brez sedeža" value={stats.unseated} tone={stats.unseated > 0 ? "clay" : undefined} />
        </dl>
        {stats.tables > 0 && stats.free < stats.unseated && stats.unseated > 0 && (
          <p className="rounded-md bg-clay-50 px-3 py-2 text-[12.5px] leading-snug text-clay-700">
            Prostih sedežev: {stats.free}. Brez sedeža: {countLabel(stats.unseated, PEOPLE)}. Dodajte mize ali sedeže.
          </p>
        )}

        {!readOnly && (
          <Section title="Prostor">
            <div className="grid grid-cols-2 gap-2">
              <NumberField label="Širina" unit="m" step={0.5} decimals={1} value={doc.room.width / 100} min={2} max={200} onCommit={(v) => setRoom({ width: Math.round(v * 100) })} />
              <NumberField label="Dolžina" unit="m" step={0.5} decimals={1} value={doc.room.height / 100} min={2} max={200} onCommit={(v) => setRoom({ height: Math.round(v * 100) })} />
            </div>
            <div className="mt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-ink-2">Velikost mreže</span>
                <Segmented
                  size="sm"
                  value={String(doc.room.gridSize)}
                  onChange={(v) => setRoom({ gridSize: Number(v) })}
                  options={[
                    { value: "25", label: "25 cm" },
                    { value: "50", label: "50 cm" },
                    { value: "100", label: "1 m" },
                  ]}
                />
              </div>
              <label className="flex items-center justify-between gap-3 text-[13px] text-ink-2">
                Prikaži mrežo
                <Switch checked={doc.room.showGrid} onCheckedChange={(v) => setRoom({ showGrid: v })} />
              </label>
              <label className="flex items-center justify-between gap-3 text-[13px] text-ink-2">
                Pripni na mrežo
                <Switch checked={doc.room.snap} onCheckedChange={(v) => setRoom({ snap: v })} />
              </label>
            </div>
          </Section>
        )}

        <Section title={`Mize · ${tables.length}`}>
          {tables.length === 0 ? (
            <p className="text-[12.5px] text-ink-3">Dodajte prvo mizo z gumbom »Miza« v orodni vrstici.</p>
          ) : (
            <ul className="divide-y divide-line rounded-md border border-line">
              {tables.map((t) => {
                const usable = t.seats.filter((s) => s.status !== "unavailable").length;
                const taken = t.seats.filter((s) => doc.assignments[s.id]).length;
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => onSelect(new Set([t.id]), true)} className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[13px] hover:bg-sunken">
                      <ShapeIcon shape={t.shape as TableShape} small />
                      <span className="min-w-0 flex-1 truncate text-ink">{tableDisplayName(t)}</span>
                      <span className={cn("text-[12px] tabular", taken === usable && usable > 0 ? "text-yes" : "text-ink-3")}>
                        {taken}/{usable}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "clay" }) {
  return (
    <div className="rounded-md border border-line px-3 py-2">
      <dt className="text-[11.5px] text-ink-3">{label}</dt>
      <dd className={cn("text-[18px] font-semibold tabular leading-tight", tone === "clay" ? "text-clay-600" : "text-ink")}>{value}</dd>
    </div>
  );
}

/* ───────────── Small controls ───────────── */

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-ink-3">{title}</h3>
      {children}
    </section>
  );
}

function Stepper({ label, value, min, max, onChange, disabled }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] text-ink-2">{label}</span>
      <div className="flex items-center rounded-md border border-line-strong bg-surface">
        <button type="button" aria-label={`${label}: manj`} disabled={disabled || value <= min} onClick={() => onChange(value - 1)} className="grid size-8 place-items-center text-ink-2 hover:text-ink disabled:opacity-40">
          <Minus className="size-3.5" />
        </button>
        <span className="w-7 text-center text-[13.5px] font-medium tabular text-ink" aria-live="polite">
          {value}
        </span>
        <button type="button" aria-label={`${label}: več`} disabled={disabled || value >= max} onClick={() => onChange(value + 1)} className="grid size-8 place-items-center text-ink-2 hover:text-ink disabled:opacity-40">
          <Plus className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

function TextField({
  value,
  onCommit,
  inputRef,
  ...rest
}: { value: string; onCommit: (v: string) => void; inputRef?: React.RefObject<HTMLInputElement | null> } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <Input
      ref={inputRef}
      value={v}
      maxLength={60}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setV(value);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className="h-9"
      {...rest}
    />
  );
}

export function NumberField({
  label,
  unit,
  prefix,
  value,
  min,
  max,
  step = 1,
  decimals = 0,
  onCommit,
  disabled,
  className,
  ...rest
}: {
  label?: string;
  unit?: string;
  prefix?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  decimals?: number;
  onCommit: (v: number) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const fmt = (n: number) => (decimals ? n.toFixed(decimals).replace(".", ",") : String(Math.round(n)));
  const [v, setV] = useState(fmt(value));
  useEffect(() => setV(fmt(value)), [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const commitValue = () => {
    const n = Number(v.replace(",", ".").replace(/[^\d.-]/g, ""));
    if (!Number.isFinite(n) || v.trim() === "") return setV(fmt(value));
    const clamped = Math.min(max, Math.max(min, n));
    setV(fmt(clamped));
    if (Math.abs(clamped - value) > 1e-6) onCommit(clamped);
  };
  return (
    <label className={cn("block", className)}>
      {label && <span className="mb-1 block text-[12px] text-ink-3">{label}</span>}
      <span className={cn("flex h-9 items-center rounded-md border border-line-strong bg-surface px-2.5 focus-within:border-pine-500 focus-within:ring-2 focus-within:ring-pine-500/20", disabled && "opacity-50")}>
        {prefix && <span className="mr-1 text-[13px] text-ink-3">{prefix}</span>}
        <input
          inputMode={decimals ? "decimal" : "numeric"}
          value={v}
          disabled={disabled}
          aria-label={rest["aria-label"] ?? label}
          onChange={(e) => setV(e.target.value)}
          onBlur={commitValue}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              const n = Number(v.replace(",", ".")) || 0;
              const next = Math.min(max, Math.max(min, n + (e.key === "ArrowUp" ? step : -step) * (e.shiftKey ? 10 : 1)));
              setV(fmt(next));
              onCommit(next);
            }
          }}
          className="w-full min-w-0 bg-transparent text-[13.5px] tabular text-ink outline-none"
        />
        {unit && <span className="ml-1 text-[12.5px] text-ink-3">{unit}</span>}
      </span>
    </label>
  );
}

export function ShapeIcon({ shape, small }: { shape: TableShape; small?: boolean }) {
  const s = small ? 16 : 26;
  const common = { fill: "#fff", stroke: "currentColor", strokeWidth: 1.4 };
  return (
    <svg width={s} height={s} viewBox="0 0 26 26" className="shrink-0 text-ink-2" aria-hidden>
      {shape === "round" && <circle cx={13} cy={13} r={8} {...common} />}
      {shape === "square" && <rect x={6} y={6} width={14} height={14} rx={1.5} {...common} />}
      {shape === "rect" && <rect x={3.5} y={8} width={19} height={10} rx={1.5} {...common} />}
      {shape === "banquet" && <rect x={1.5} y={10} width={23} height={6} rx={1} {...common} />}
      {shape === "oval" && <ellipse cx={13} cy={13} rx={10} ry={6.5} {...common} />}
      {shape === "halfround" && <path d="M 4 9 L 22 9 A 9 9 0 0 1 4 9 Z" {...common} />}
    </svg>
  );
}
