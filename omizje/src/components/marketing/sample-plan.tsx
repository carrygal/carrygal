import { createElement, createTable, updateObject } from "@/lib/seating/ops";
import type { PlanDoc } from "@/lib/seating/types";
import { StaticPlan, type Occupant } from "@/components/seating/plan-render";

/** A fixed example plan drawn with the same renderer as the real editor (deterministic ids for SSR). */
function sampleDoc() {
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  let doc: PlanDoc = { room: { width: 1200, height: 760, gridSize: 50, snap: true, showGrid: false }, objects: [], assignments: {}, rules: [] };
  const add = (o: PlanDoc["objects"][number]) => (doc = { ...doc, objects: [...doc.objects, o] });

  const head = createTable(doc, "banquet", 600, 120, id);
  add({ ...head, label: "Glavna miza" });
  doc = updateObject(doc, head.id, { w: 360, h: 90, seatConfig: { top: 0, right: 0, bottom: 6, left: 0 } }, id).doc;
  for (const [x, y] of [
    [230, 380],
    [600, 430],
    [970, 380],
  ] as const) {
    const t = createTable(doc, "round", x, y, id);
    add(t);
    doc = updateObject(doc, t.id, { seatConfig: { count: 8 } }, id).doc;
  }
  const floor = createElement(doc, "dancefloor", 600, 640, id);
  add({ ...floor, w: 300, h: 150 });
  add({ ...createElement(doc, "buffet", 120, 660, id), w: 180, h: 60 });
  add({ ...createElement(doc, "entrance", 1060, 760, id), w: 150 });
  return doc;
}

const NAMES = [
  ["Ana Kovač", "Luka Kovač", "Maja Novak", "Jure Novak", "Eva Horvat", "Tim Horvat"],
  ["Nina Zupan", "Rok Zupan", "Sara Golob", "Matej Golob", "Teja Vidmar", "Žiga Vidmar", "Petra Kos"],
  ["Urška Mlakar", "Gregor Mlakar", "Katja Bizjak", "Primož Bizjak", "Lana Bizjak", "Marko Kranjc", "Tina Kranjc", "Klemen Jerman"],
  ["Mojca Potočnik", "Janez Potočnik", "Vesna Turk", "Andrej Turk", "Špela Hribar"],
];

export function SamplePlan({ className }: { className?: string }) {
  const doc = sampleDoc();
  const occupants: Record<string, Occupant> = {};
  doc.objects
    .filter((o) => o.kind === "table")
    .forEach((t, ti) => {
      t.seats.forEach((s, si) => {
        const name = NAMES[ti]?.[si];
        if (name) occupants[s.id] = { name, tentative: ti === 2 && si === 7 };
      });
    });
  return (
    <svg viewBox="-40 -40 1280 840" className={className} role="img" aria-label="Primer sedežnega reda: glavna miza, tri okrogle mize, plesišče in bife">
      <StaticPlan room={doc.room} objects={doc.objects} opts={{ occupants, showSeatNumbers: false }} />
    </svg>
  );
}
