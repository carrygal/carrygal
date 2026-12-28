import type { ElementShape, PlanObject, Seat, SeatConfig, SeatSide, TableShape } from "./types";

/** Chair footprint and clearance, in centimetres. */
export const CHAIR_W = 46;
export const CHAIR_D = 42;
export const CHAIR_GAP = 6;
/** Comfortable centre-to-centre spacing between neighbouring chairs. */
export const SEAT_PITCH = 60;

const RAD = Math.PI / 180;

export interface SeatPlacement {
  side: SeatSide;
  index: number;
  number: number;
  /** Table-local position (before table rotation), relative to the table centre. */
  x: number;
  y: number;
  /** Chair rotation in degrees (0 = chair above the table, facing down). */
  angle: number;
}

/** Order in which sides are numbered: clockwise, starting at the top-left. */
const SIDE_ORDER: SeatSide[] = ["top", "right", "bottom", "left"];

export function seatCountOf(obj: Pick<PlanObject, "shape" | "seatConfig">) {
  const c = obj.seatConfig ?? {};
  if (obj.shape === "round" || obj.shape === "oval" || obj.shape === "halfround") return c.count ?? 0;
  return (c.top ?? 0) + (c.right ?? 0) + (c.bottom ?? 0) + (c.left ?? 0);
}

/** Expected (side, index) slots for a table configuration, in seat-number order. */
export function seatSlots(shape: TableShape, cfg: SeatConfig): { side: SeatSide; index: number }[] {
  if (shape === "round" || shape === "oval" || shape === "halfround") {
    return Array.from({ length: Math.max(0, cfg.count ?? 0) }, (_, i) => ({ side: "around" as const, index: i }));
  }
  const out: { side: SeatSide; index: number }[] = [];
  for (const side of SIDE_ORDER) {
    const n = Math.max(0, (cfg as Record<string, number | undefined>)[side] ?? 0);
    for (let i = 0; i < n; i++) out.push({ side, index: i });
  }
  return out;
}

function ellipsePoints(a: number, b: number, n: number, offset: number) {
  // Distribute n points evenly by arc length, starting at the top and moving clockwise.
  const M = 720;
  const pts: { t: number; len: number }[] = [];
  let total = 0;
  let prev = { x: 0, y: -b };
  for (let k = 0; k <= M; k++) {
    const t = -Math.PI / 2 + (k / M) * Math.PI * 2;
    const p = { x: a * Math.cos(t), y: b * Math.sin(t) };
    if (k > 0) total += Math.hypot(p.x - prev.x, p.y - prev.y);
    pts.push({ t, len: total });
    prev = p;
  }
  const res: { x: number; y: number; angle: number }[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const target = (i / n) * total;
    while (j < pts.length - 1 && pts[j + 1].len < target) j++;
    const p0 = pts[j];
    const p1 = pts[Math.min(j + 1, pts.length - 1)];
    const f = p1.len === p0.len ? 0 : (target - p0.len) / (p1.len - p0.len);
    const t = p0.t + (p1.t - p0.t) * f;
    const nx = b * Math.cos(t);
    const ny = a * Math.sin(t);
    const nl = Math.hypot(nx, ny) || 1;
    res.push({
      x: a * Math.cos(t) + (nx / nl) * offset,
      y: b * Math.sin(t) + (ny / nl) * offset,
      angle: Math.atan2(ny, nx) / RAD + 90,
    });
  }
  return res;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Computes every chair position of a table in table-local coordinates. Values are rounded to
 * 0.01 so that the server and every browser produce identical output.
 */
export function computeSeatPlacements(shape: TableShape, w: number, h: number, cfg: SeatConfig): SeatPlacement[] {
  return rawSeatPlacements(shape, w, h, cfg).map((p) => ({ ...p, x: r2(p.x), y: r2(p.y), angle: r2(((p.angle % 360) + 360) % 360) }));
}

function rawSeatPlacements(shape: TableShape, w: number, h: number, cfg: SeatConfig): SeatPlacement[] {
  const off = CHAIR_GAP + CHAIR_D / 2;
  const slots = seatSlots(shape, cfg);
  const out: SeatPlacement[] = [];

  if (shape === "round" || shape === "oval") {
    const pts = ellipsePoints(w / 2, h / 2, slots.length, off);
    slots.forEach((s, i) => out.push({ ...s, number: i + 1, ...pts[i] }));
    return out;
  }

  if (shape === "halfround") {
    // Flat edge at the top (against a wall or facing the room), chairs along the curved edge.
    const r = w / 2 + off;
    const n = slots.length;
    slots.forEach((s, i) => {
      const theta = Math.PI * ((i + 0.5) / n); // 0 = right, π/2 = bottom, π = left
      out.push({ ...s, number: i + 1, x: r * Math.cos(theta), y: -h / 2 + r * Math.sin(theta), angle: theta / RAD + 90 });
    });
    return out;
  }

  const counts: Record<string, number> = { top: cfg.top ?? 0, right: cfg.right ?? 0, bottom: cfg.bottom ?? 0, left: cfg.left ?? 0 };
  let number = 1;
  for (const s of slots) {
    const n = counts[s.side];
    const f = (s.index + 0.5) / n;
    let p: { x: number; y: number; angle: number };
    switch (s.side) {
      case "top":
        p = { x: -w / 2 + f * w, y: -h / 2 - off, angle: 0 };
        break;
      case "right":
        p = { x: w / 2 + off, y: -h / 2 + f * h, angle: 90 };
        break;
      case "bottom":
        p = { x: w / 2 - f * w, y: h / 2 + off, angle: 180 };
        break;
      default:
        p = { x: -w / 2 - off, y: h / 2 - f * h, angle: 270 };
    }
    out.push({ ...s, number: number++, ...p });
  }
  return out;
}

/** seatId → printed seat number (numbering follows the slot order, clockwise from the top). */
export function seatNumbers(obj: Pick<PlanObject, "shape" | "seatConfig" | "seats">) {
  const bySlot = new Map(seatSlots(obj.shape as TableShape, obj.seatConfig ?? {}).map((s, i) => [`${s.side}:${s.index}`, i + 1]));
  return new Map(obj.seats.map((s) => [s.id, bySlot.get(`${s.side}:${s.index}`) ?? 0]));
}

/** Keeps seat identities stable when a table's configuration changes. */
export function reconcileSeats(existing: Seat[], shape: TableShape, cfg: SeatConfig, newId: () => string): Seat[] {
  const key = (s: { side: SeatSide; index: number }) => `${s.side}:${s.index}`;
  const byKey = new Map(existing.map((s) => [key(s), s]));
  return seatSlots(shape, cfg).map(
    (slot) => byKey.get(key(slot)) ?? { id: newId(), side: slot.side, index: slot.index, locked: false, status: "open", note: null },
  );
}

/** Minimum table size that fits the requested chairs without overlap. */
export function minimumTableSize(shape: TableShape, cfg: SeatConfig) {
  if (shape === "round") {
    const n = cfg.count ?? 0;
    const circ = n * SEAT_PITCH;
    const d = Math.max(70, Math.ceil((circ / Math.PI - 2 * (CHAIR_GAP + CHAIR_D / 2)) / 10) * 10);
    return { w: d, h: d };
  }
  if (shape === "oval") {
    const n = cfg.count ?? 0;
    const w = Math.max(120, Math.ceil(((n * SEAT_PITCH) / Math.PI) / 10) * 10 + 40);
    return { w, h: Math.max(80, Math.round(w * 0.55)) };
  }
  if (shape === "halfround") {
    const n = cfg.count ?? 0;
    const d = Math.max(100, Math.ceil(((n * SEAT_PITCH * 2) / Math.PI - 2 * (CHAIR_GAP + CHAIR_D / 2)) / 10) * 10);
    return { w: d, h: d / 2 };
  }
  const horiz = Math.max(cfg.top ?? 0, cfg.bottom ?? 0);
  const vert = Math.max(cfg.left ?? 0, cfg.right ?? 0);
  return { w: Math.max(60, horiz * SEAT_PITCH), h: Math.max(60, vert * SEAT_PITCH) };
}

export const TABLE_DEFAULTS: Record<TableShape, { w: number; h: number; cfg: SeatConfig; label: string }> = {
  round: { w: 160, h: 160, cfg: { count: 8 }, label: "Okrogla" },
  square: { w: 120, h: 120, cfg: { top: 2, right: 2, bottom: 2, left: 2 }, label: "Kvadratna" },
  rect: { w: 180, h: 90, cfg: { top: 3, right: 1, bottom: 3, left: 1 }, label: "Pravokotna" },
  banquet: { w: 420, h: 90, cfg: { top: 7, right: 0, bottom: 7, left: 0 }, label: "Banketna" },
  oval: { w: 240, h: 130, cfg: { count: 10 }, label: "Ovalna" },
  halfround: { w: 160, h: 80, cfg: { count: 4 }, label: "Polkrožna" },
};

export const ELEMENT_DEFAULTS: Record<ElementShape, { w: number; h: number; label: string }> = {
  dancefloor: { w: 450, h: 400, label: "Plesišče" },
  stage: { w: 600, h: 250, label: "Oder" },
  buffet: { w: 360, h: 80, label: "Švedska miza" },
  bar: { w: 320, h: 70, label: "Šank" },
  dj: { w: 220, h: 90, label: "DJ" },
  kitchen: { w: 400, h: 300, label: "Kuhinja" },
  cake: { w: 90, h: 90, label: "Torta" },
  gifts: { w: 140, h: 80, label: "Darila" },
  entrance: { w: 200, h: 24, label: "Vhod" },
  door: { w: 100, h: 20, label: "Vrata" },
  window: { w: 160, h: 16, label: "Okno" },
  wall: { w: 400, h: 16, label: "Stena" },
  pillar: { w: 50, h: 50, label: "Steber" },
  plant: { w: 70, h: 70, label: "Rastlina" },
  custom: { w: 200, h: 150, label: "Element" },
};

export function rotatePoint(x: number, y: number, deg: number) {
  const r = deg * RAD;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: r2(x * c - y * s), y: r2(x * s + y * c) };
}

/** World-space position of each seat of a table. */
export function worldSeats(obj: PlanObject) {
  if (obj.kind !== "table") return [];
  const placements = computeSeatPlacements(obj.shape as TableShape, obj.w, obj.h, obj.seatConfig ?? {});
  const byKey = new Map(placements.map((p) => [`${p.side}:${p.index}`, p]));
  return obj.seats
    .map((seat) => {
      const p = byKey.get(`${seat.side}:${seat.index}`);
      if (!p) return null;
      const r = rotatePoint(p.x, p.y, obj.rotation);
      return { seat, placement: p, x: obj.x + r.x, y: obj.y + r.y, angle: p.angle + obj.rotation };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);
}

/** Axis-aligned bounds of an object including its chairs, in world space. */
export function objectBounds(obj: PlanObject) {
  const pad = obj.kind === "table" && obj.seats.length ? CHAIR_GAP + CHAIR_D : 0;
  const hw = obj.w / 2 + pad;
  const hh = obj.h / 2 + pad;
  const corners = [
    rotatePoint(-hw, -hh, obj.rotation),
    rotatePoint(hw, -hh, obj.rotation),
    rotatePoint(hw, hh, obj.rotation),
    rotatePoint(-hw, hh, obj.rotation),
  ];
  const xs = corners.map((c) => c.x + obj.x);
  const ys = corners.map((c) => c.y + obj.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

export function unionBounds(objs: PlanObject[]) {
  if (!objs.length) return null;
  return objs.map(objectBounds).reduce((a, b) => ({
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  }));
}

export function tableDisplayName(obj: Pick<PlanObject, "label" | "number">) {
  if (obj.label.trim()) return obj.label.trim();
  return obj.number != null ? `Miza ${obj.number}` : "Miza";
}

/** Short form of a guest name for chair labels: "Ana N." */
export function shortName(name: string, max = 14) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].length > max ? parts[0].slice(0, max - 1) + "…" : parts[0];
  const first = parts[0];
  const candidate = `${first} ${parts[parts.length - 1][0]}.`;
  return candidate.length > max ? first.slice(0, max - 1) + "…" : candidate;
}
