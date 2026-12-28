"use client";

import { useMemo, useState } from "react";
import { CircleAlert, CircleCheck, CircleDashed, Trash2 } from "lucide-react";
import { tableDisplayName } from "@/lib/seating/geometry";
import { addRule, removeRule, type Conflict } from "@/lib/seating/ops";
import type { PlanDoc, RuleKind, SeatableGuest } from "@/lib/seating/types";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Segmented } from "@/components/ui/controls";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<RuleKind, string> = { together: "Skupaj", apart: "Ločeno", table: "Za mizo" };

export function RulesPanel({
  doc,
  guests,
  conflicts,
  commit,
  tableOf,
  onLocate,
  readOnly,
}: {
  doc: PlanDoc;
  guests: SeatableGuest[];
  conflicts: Conflict[];
  commit: (fn: (d: PlanDoc) => PlanDoc) => void;
  tableOf: (attendeeId: string) => string | null;
  onLocate: (attendeeId: string) => void;
  readOnly: boolean;
}) {
  const [kind, setKind] = useState<RuleKind>("together");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [t, setT] = useState("");
  const name = useMemo(() => new Map(guests.map((g) => [g.id, g.name])), [guests]);
  const tables = doc.objects.filter((o) => o.kind === "table").sort((x, y) => (x.number ?? 0) - (y.number ?? 0));
  const conflictIds = new Set(conflicts.map((c) => c.ruleId));
  const sortedGuests = [...guests].sort((x, y) => x.name.localeCompare(y.name, "sl"));

  const canAdd = a && (kind === "table" ? !!t : !!b && b !== a);
  const add = () => {
    if (!canAdd) return;
    commit((d) => addRule(d, { kind, attendeeId: a, otherAttendeeId: kind === "table" ? null : b, tableId: kind === "table" ? t : null }));
    setB("");
    setT("");
  };

  const state = (r: PlanDoc["rules"][number]): "conflict" | "ok" | "open" => {
    if (conflictIds.has(r.id)) return "conflict";
    const ta = tableOf(r.attendeeId);
    if (r.kind === "table") return ta ? "ok" : "open";
    const tb = r.otherAttendeeId ? tableOf(r.otherAttendeeId) : null;
    return ta && tb ? "ok" : "open";
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!readOnly && (
        <div className="space-y-2.5 border-b border-line px-3 py-3">
          <Segmented
            size="sm"
            value={kind}
            onChange={setKind}
            className="w-full [&>button]:flex-1"
            options={(["together", "apart", "table"] as RuleKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          />
          <NativeSelect value={a} onChange={(e) => setA(e.target.value)} aria-label="Prva oseba" className="h-8 text-[13px]">
            <option value="">Izberite osebo …</option>
            {sortedGuests.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </NativeSelect>
          {kind === "table" ? (
            <NativeSelect value={t} onChange={(e) => setT(e.target.value)} aria-label="Miza" className="h-8 text-[13px]">
              <option value="">{tables.length ? "Izberite mizo …" : "Najprej dodajte mizo"}</option>
              {tables.map((x) => (
                <option key={x.id} value={x.id}>
                  {tableDisplayName(x)}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <NativeSelect value={b} onChange={(e) => setB(e.target.value)} aria-label="Druga oseba" className="h-8 text-[13px]">
              <option value="">{kind === "together" ? "Naj sedi skupaj z …" : "Naj ne sedi skupaj z …"}</option>
              {sortedGuests
                .filter((g) => g.id !== a)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </NativeSelect>
          )}
          <Button size="sm" className="w-full" disabled={!canAdd} onClick={add}>
            Dodaj pravilo
          </Button>
          <p className="text-[11.5px] leading-snug text-ink-3">Člani istega vabila (družine, pari) so pri predlogu razporeditve samodejno skupaj.</p>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        {doc.rules.length === 0 ? (
          <p className="px-4 py-8 text-center text-[12.5px] leading-relaxed text-ink-3">
            Pravila pomagajo pri razporejanju: kdo naj sedi skupaj, kdo ločeno in kdo za določeno mizo. Upošteva jih predlog razporeditve, kršitve pa so označene na načrtu.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {doc.rules.map((r) => {
              const s = state(r);
              const other = r.kind === "table" ? tables.find((x) => x.id === r.tableId) : null;
              const conflict = conflicts.find((c) => c.ruleId === r.id);
              return (
                <li key={r.id} className={cn("group flex items-start gap-2.5 px-3 py-2.5", s === "conflict" && "bg-no-soft/50")}>
                  <span className="mt-0.5">
                    {s === "conflict" ? (
                      <CircleAlert className="size-4 text-no" aria-label="Kršeno" />
                    ) : s === "ok" ? (
                      <CircleCheck className="size-4 text-yes" aria-label="Izpolnjeno" />
                    ) : (
                      <CircleDashed className="size-4 text-ink-3" aria-label="Še ni posedeno" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 text-[13px] leading-snug">
                    <button type="button" className="font-medium text-ink hover:underline" onClick={() => onLocate(r.attendeeId)}>
                      {name.get(r.attendeeId) ?? "?"}
                    </button>
                    <span className="text-ink-3"> {r.kind === "together" ? "skupaj z" : r.kind === "apart" ? "ločeno od" : "za mizo"} </span>
                    {r.kind === "table" ? (
                      <span className="font-medium text-ink">{other ? tableDisplayName(other) : "?"}</span>
                    ) : (
                      <button type="button" className="font-medium text-ink hover:underline" onClick={() => r.otherAttendeeId && onLocate(r.otherAttendeeId)}>
                        {name.get(r.otherAttendeeId ?? "") ?? "?"}
                      </button>
                    )}
                    {conflict && <p className="mt-0.5 text-[12px] text-no">{conflict.message}</p>}
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      aria-label="Odstrani pravilo"
                      onClick={() => commit((d) => removeRule(d, r.id))}
                      className="grid size-6 shrink-0 place-items-center rounded-sm text-ink-3 opacity-60 hover:bg-line hover:text-no group-hover:opacity-100"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
