"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { minimumTableSize, objectBounds, reconcileSeats, TABLE_DEFAULTS } from "@/lib/seating/geometry";
import { distributeSides, nextTableNumber, uuid } from "@/lib/seating/ops";
import type { PlanDoc, PlanObject, TableShape } from "@/lib/seating/types";
import { TABLE_SHAPES } from "@/lib/seating/types";
import { countLabel, PEOPLE } from "@/lib/format";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { Kbd } from "@/components/ui/misc";
import { NumberField, ShapeIcon } from "./inspector";
import { cn } from "@/lib/utils";

/* ───────────── Suggestion ───────────── */

export function SuggestDialog({
  open,
  onOpenChange,
  unseatedYes,
  unseatedMaybe,
  freeSeats,
  onRun,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  unseatedYes: number;
  unseatedMaybe: number;
  freeSeats: number;
  onRun: (includeMaybe: boolean) => void;
}) {
  const [maybe, setMaybe] = useState(false);
  const total = unseatedYes + (maybe ? unseatedMaybe : 0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Predlog razporeditve" description="Omizje pripravi predlog za goste, ki še nimajo sedeža. Predlog najprej pregledate, nato ga sprejmete ali zavržete.">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-ink-2">
          <li className="flex gap-2">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-pine-500" />
            Obstoječih razporeditev, zaklenjenih in rezerviranih sedežev ne spreminja.
          </li>
          <li className="flex gap-2">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-pine-500" />
            Člane istega vabila in osebe s pravilom »skupaj« posede drug ob drugega.
          </li>
          <li className="flex gap-2">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-pine-500" />
            Upošteva želene mize in pravila »ločeno«, goste iz iste skupine pa poskuša posesti skupaj.
          </li>
        </ul>
        <div className="mt-4 rounded-lg border border-line bg-canvas/60 px-4 py-3 text-[13.5px]">
          <div className="flex justify-between">
            <span className="text-ink-2">Brez sedeža</span>
            <span className="font-medium tabular text-ink">{countLabel(total, PEOPLE)}</span>
          </div>
          <div className="mt-1 flex justify-between">
            <span className="text-ink-2">Prostih sedežev</span>
            <span className="font-medium tabular text-ink">{freeSeats}</span>
          </div>
        </div>
        {unseatedMaybe > 0 && (
          <label className="mt-4 flex items-start gap-2.5 text-[13.5px] text-ink">
            <Checkbox checked={maybe} onCheckedChange={(v) => setMaybe(v === true)} className="mt-0.5" />
            <span>
              Vključi tudi goste z odgovorom »Morda« ({unseatedMaybe})
              <span className="block text-[12.5px] text-ink-3">Na načrtu bodo označeni kot negotovi.</span>
            </span>
          </label>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Prekliči
          </Button>
          <Button
            disabled={total === 0 || freeSeats === 0}
            onClick={() => {
              onRun(maybe);
              onOpenChange(false);
            }}
          >
            <Sparkles /> Pripravi predlog
          </Button>
        </DialogFooter>
        {(total === 0 || freeSeats === 0) && (
          <p className="mt-3 text-[12.5px] text-ink-3">{total === 0 ? "Vsi gostje že imajo sedež." : "Ni prostih sedežev. Najprej dodajte mize."}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Add several tables ───────────── */

export function BulkTablesDialog({ open, onOpenChange, doc, onAdd }: { open: boolean; onOpenChange: (o: boolean) => void; doc: PlanDoc; onAdd: (objs: PlanObject[]) => void }) {
  const [shape, setShape] = useState<TableShape>("round");
  const [count, setCount] = useState(6);
  const [seats, setSeats] = useState(8);
  const [perRow, setPerRow] = useState(3);
  const [aisle, setAisle] = useState(120);

  const build = () => {
    const around = shape === "round" || shape === "oval" || shape === "halfround";
    const cfg = around ? { count: seats } : distributeSides(shape, seats);
    const def = TABLE_DEFAULTS[shape];
    const min = minimumTableSize(shape, cfg);
    const w = Math.max(def.w, min.w);
    const h = shape === "round" ? Math.max(def.w, min.w) : Math.max(def.h, min.h);
    const sample: PlanObject = { id: "x", kind: "table", shape, label: "", number: 0, x: 0, y: 0, w, h, rotation: 0, style: "linen", seatConfig: cfg, locked: false, z: 0, seats: reconcileSeats([], shape, cfg, uuid) };
    const b = objectBounds(sample);
    const cellW = b.maxX - b.minX + aisle;
    const cellH = b.maxY - b.minY + aisle;
    const start = { x: 150 + cellW / 2 - aisle / 2, y: 150 + cellH / 2 - aisle / 2 };
    let n = nextTableNumber(doc);
    const z = doc.objects.reduce((m, o) => Math.max(m, o.z), 0) + 1;
    return Array.from({ length: count }, (_, i) => {
      const col = i % perRow;
      const row = Math.floor(i / perRow);
      return { ...sample, id: uuid(), number: n++, z: z + i, x: Math.round(start.x + col * cellW), y: Math.round(start.y + row * cellH), seats: reconcileSeats([], shape, cfg, uuid) };
    });
  };
  const preview = build();
  const extent = preview.reduce((m, o) => {
    const b = objectBounds(o);
    return { x: Math.max(m.x, b.maxX), y: Math.max(m.y, b.maxY) };
  }, { x: 0, y: 0 });
  const overflow = extent.x > doc.room.width || extent.y > doc.room.height;
  const around = shape === "round" || shape === "oval" || shape === "halfround";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Dodaj več miz" description="Mize bodo razporejene v mrežo v zgornjem levem delu prostora. Nato jih lahko premaknete skupaj.">
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
          {TABLE_SHAPES.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={shape === s.value}
              onClick={() => setShape(s.value)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-md border px-1 py-2 text-[11px] text-ink-2",
                shape === s.value ? "border-pine-600 bg-pine-50 text-pine-800" : "border-line hover:bg-sunken",
              )}
            >
              <ShapeIcon shape={s.value} />
              {s.label.replace(" miza", "").replace("Dolga ", "")}
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumberField label="Število miz" value={count} min={1} max={60} onCommit={setCount} />
          <NumberField label={around ? "Sedežev na mizo" : "Sedežev na mizo"} value={seats} min={1} max={shape === "halfround" ? 12 : 40} onCommit={setSeats} />
          <NumberField label="Miz v vrsti" value={perRow} min={1} max={20} onCommit={setPerRow} />
          <NumberField label="Prehod" unit="cm" value={aisle} min={60} max={400} onCommit={setAisle} />
        </div>
        <p className="mt-3 text-[13px] text-ink-2">
          Skupaj sedežev: {count * seats}.
        </p>
        {overflow && <p className="mt-2 rounded-md bg-clay-50 px-3 py-2 text-[12.5px] text-clay-700">Mize bodo segale čez rob prostora. Zmanjšajte prehod ali število miz v vrsti, ali povečajte prostor.</p>}
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Prekliči
          </Button>
          <Button
            onClick={() => {
              onAdd(build());
              onOpenChange(false);
            }}
          >
            Dodaj {countLabel(count, ["mizo", "mizi", "mize", "miz"])}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Shortcuts ───────────── */

const SHORTCUTS: [string, string[]][] = [
  ["Razveljavi / uveljavi", ["Ctrl", "Z"]],
  ["Uveljavi", ["Ctrl", "Shift", "Z"]],
  ["Podvoji izbor", ["Ctrl", "D"]],
  ["Kopiraj / prilepi", ["Ctrl", "C / V"]],
  ["Izberi vse", ["Ctrl", "A"]],
  ["Izbriši izbor", ["Delete"]],
  ["Premakni za 10 cm / za mrežo", ["Puščice", "Shift"]],
  ["Zavrti za 15°", ["R", "Shift R"]],
  ["Zakleni / odkleni", ["L"]],
  ["Premikanje pogleda", ["Preslednica + vlečenje"]],
  ["Povečaj / pomanjšaj", ["Ctrl + kolešček", "+ / −"]],
  ["Prikaži vse", ["0"]],
  ["Orodje za premikanje pogleda", ["H"]],
  ["Orodje za izbiranje", ["V"]],
  ["Prosto premikanje brez pripenjanja", ["Alt + vlečenje"]],
  ["Prekliči", ["Esc"]],
];

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Bližnjice na tipkovnici" size="md">
        <dl className="divide-y divide-line">
          {SHORTCUTS.map(([label, keys]) => (
            <div key={label} className="flex items-center justify-between gap-4 py-2 text-[13.5px]">
              <dt className="text-ink-2">{label}</dt>
              <dd className="flex flex-wrap justify-end gap-1">
                {keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[12.5px] text-ink-3">Na računalniku Mac uporabite tipko ⌘ namesto Ctrl.</p>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Save conflict ───────────── */

export function ConflictDialog({ open, onReload, onOverwrite, busy }: { open: boolean; onReload: () => void; onOverwrite: () => void; busy: boolean }) {
  return (
    <Dialog open={open}>
      <DialogContent
        title="Načrt je bil medtem spremenjen"
        description="Sedežni red je bil shranjen v drugem oknu ali na drugi napravi. Izberite, katera različica naj velja."
        hideClose
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <div className="space-y-2 text-[13.5px] text-ink-2">
          <p>
            <strong className="font-medium text-ink">Naloži najnovejšo različico</strong> – vaše zadnje spremembe v tem oknu bodo zavržene.
          </p>
          <p>
            <strong className="font-medium text-ink">Obdrži moje spremembe</strong> – vaša različica bo shranjena namesto druge.
          </p>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onReload} disabled={busy}>
            Naloži najnovejšo različico
          </Button>
          <Button onClick={onOverwrite} loading={busy}>
            Obdrži moje spremembe
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
