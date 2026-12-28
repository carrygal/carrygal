import * as React from "react";
import { CHAIR_D, CHAIR_W, computeSeatPlacements, rotatePoint, shortName, tableDisplayName } from "@/lib/seating/geometry";
import type { PlanObject, Room, Seat, TableShape } from "@/lib/seating/types";

/* ───────────── Palette (SVG works in world units: centimetres) ───────────── */

export const TABLE_STYLE_PAINT: Record<string, { fill: string; stroke: string; inner: string; text: string; sub: string }> = {
  linen: { fill: "#ffffff", stroke: "#c9bfb1", inner: "#ece6dd", text: "#1d1a16", sub: "#8f877c" },
  wood: { fill: "#e9d8bf", stroke: "#bf9f78", inner: "#dcc6a6", text: "#4a3726", sub: "#7f6448" },
  sage: { fill: "#e4ede5", stroke: "#9fb9a6", inner: "#d0dfd3", text: "#1e382c", sub: "#4f6f5d" },
  charcoal: { fill: "#46433f", stroke: "#2d2b28", inner: "#5a5651", text: "#f7f4ef", sub: "#c9c2b8" },
};

export type Occupant = { name: string; color?: string | null; tentative?: boolean; ghost?: boolean };

export interface RenderOptions {
  occupants: Record<string, Occupant | undefined>;
  /** seats to emphasise (e.g. the viewing guest's own seat) */
  highlight?: Set<string>;
  /** seat currently targeted by a drag */
  dropTarget?: string | null;
  showSeatNumbers?: boolean;
  showNames?: boolean;
  conflictSeats?: Set<string>;
  interactive?: boolean;
}

export function upright(deg: number) {
  const r = ((deg % 360) + 360) % 360;
  return r > 90 && r < 270 ? deg + 180 : deg;
}

/* ───────────── Room ───────────── */

export function RoomLayer({ room, showGrid }: { room: Room; showGrid: boolean }) {
  const g = room.gridSize;
  return (
    <g>
      <defs>
        <pattern id="omz-grid" width={g} height={g} patternUnits="userSpaceOnUse">
          <path d={`M ${g} 0 L 0 0 0 ${g}`} fill="none" stroke="#e9e3da" strokeWidth={1.2} />
        </pattern>
        <pattern id="omz-grid-major" width={g * 5} height={g * 5} patternUnits="userSpaceOnUse">
          <rect width={g * 5} height={g * 5} fill="url(#omz-grid)" />
          <path d={`M ${g * 5} 0 L 0 0 0 ${g * 5}`} fill="none" stroke="#ddd5c9" strokeWidth={1.6} />
        </pattern>
        <pattern id="omz-parquet" width="60" height="60" patternUnits="userSpaceOnUse">
          <rect width="60" height="60" fill="#efe6d7" />
          <rect width="30" height="30" fill="#e7dbc8" />
          <rect x="30" y="30" width="30" height="30" fill="#e7dbc8" />
        </pattern>
        <pattern id="omz-hatch" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="16" height="16" fill="#f1ece4" />
          <line x1="0" y1="0" x2="0" y2="16" stroke="#ddd3c5" strokeWidth="5" />
        </pattern>
        <pattern id="omz-seat-off" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill="#eeeae4" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="#d5ccbf" strokeWidth="3" />
        </pattern>
      </defs>
      <rect x={0} y={0} width={room.width} height={room.height} fill="#fcfbf8" />
      {showGrid && <rect x={0} y={0} width={room.width} height={room.height} fill="url(#omz-grid-major)" />}
      <rect x={-6} y={-6} width={room.width + 12} height={room.height + 12} fill="none" stroke="#b5a998" strokeWidth={12} rx={4} />
    </g>
  );
}

/* ───────────── Room elements ───────────── */

function ElementLabel({ text, rotation, size = 22, color = "#8d8173", y = 0 }: { text: string; rotation: number; size?: number; color?: string; y?: number }) {
  const flip = upright(rotation) !== rotation;
  return (
    <text
      y={y}
      transform={flip ? "rotate(180)" : undefined}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={size}
      letterSpacing={size * 0.14}
      fontWeight={600}
      fill={color}
      style={{ fontFamily: "var(--font-sans)", textTransform: "uppercase", pointerEvents: "none" }}
    >
      {text}
    </text>
  );
}

export function ElementShapeView({ obj }: { obj: PlanObject }) {
  const { w, h } = obj;
  const x0 = -w / 2;
  const y0 = -h / 2;
  const label = obj.label;
  const lblSize = Math.max(12, Math.min(26, Math.min(w, h) * 0.22, w / Math.max(4, label.length) * 1.1));
  switch (obj.shape) {
    case "dancefloor":
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="url(#omz-parquet)" stroke="#d2c4af" strokeWidth={3} />
          <ElementLabel text={label} rotation={obj.rotation} size={lblSize} color="#9c8b74" />
        </g>
      );
    case "stage":
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="#e3d9cb" stroke="#bfb09b" strokeWidth={3} rx={3} />
          <rect x={x0} y={h / 2 - 14} width={w} height={14} fill="#d3c6b4" />
          <ElementLabel text={label} rotation={obj.rotation} size={lblSize} color="#85776a" />
        </g>
      );
    case "buffet": {
      const n = Math.max(1, Math.floor(w / 70));
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="#ffffff" stroke="#c9bfb1" strokeWidth={2.5} rx={4} />
          {Array.from({ length: n }).map((_, i) => (
            <circle key={i} cx={x0 + ((i + 0.5) * w) / n} cy={0} r={Math.min(h * 0.3, 22)} fill="#f4efe7" stroke="#ddd3c5" strokeWidth={2} />
          ))}
          <ElementLabel text={label} rotation={obj.rotation} size={Math.min(lblSize, 16)} y={h / 2 + 18} />
        </g>
      );
    }
    case "bar":
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="#e8dfd1" stroke="#c2b39f" strokeWidth={3} rx={h / 2} />
          <rect x={x0 + 14} y={y0 + 12} width={w - 28} height={h - 24} fill="none" stroke="#d6c9b6" strokeWidth={2} rx={(h - 24) / 2} />
          <ElementLabel text={label} rotation={obj.rotation} size={lblSize} />
        </g>
      );
    case "dj":
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="#3f3c38" stroke="#2b2926" strokeWidth={3} rx={6} />
          <circle cx={-w / 4} cy={0} r={Math.min(h, w / 2) * 0.3} fill="#57534d" stroke="#6b665f" strokeWidth={2} />
          <circle cx={w / 4} cy={0} r={Math.min(h, w / 2) * 0.3} fill="#57534d" stroke="#6b665f" strokeWidth={2} />
          <ElementLabel text={label} rotation={obj.rotation} size={Math.min(lblSize, 18)} color="#e9e3da" />
        </g>
      );
    case "kitchen":
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="url(#omz-hatch)" stroke="#c7bba9" strokeWidth={3} />
          <rect x={-Math.min(w * 0.4, 110)} y={-lblSize} width={Math.min(w * 0.8, 220)} height={lblSize * 2} fill="#fcfbf8" rx={4} />
          <ElementLabel text={label} rotation={obj.rotation} size={lblSize} />
        </g>
      );
    case "entrance": {
      const leaf = Math.min(w / 2, 90);
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="#fcfbf8" />
          <line x1={x0} y1={0} x2={x0} y2={leaf} stroke="#9e8f7c" strokeWidth={4} />
          <line x1={w / 2} y1={0} x2={w / 2} y2={leaf} stroke="#9e8f7c" strokeWidth={4} />
          <path d={`M ${x0} ${leaf} A ${leaf} ${leaf} 0 0 0 ${x0 + leaf} 0`} fill="none" stroke="#b5a998" strokeWidth={2} strokeDasharray="6 6" />
          <path d={`M ${w / 2} ${leaf} A ${leaf} ${leaf} 0 0 1 ${w / 2 - leaf} 0`} fill="none" stroke="#b5a998" strokeWidth={2} strokeDasharray="6 6" />
          <ElementLabel text={label} rotation={obj.rotation} size={18} y={leaf + 26} color="#7c705f" />
        </g>
      );
    }
    case "door":
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="#fcfbf8" />
          <line x1={x0} y1={0} x2={x0} y2={w} stroke="#9e8f7c" strokeWidth={4} />
          <path d={`M ${x0} ${w} A ${w} ${w} 0 0 0 ${w / 2} 0`} fill="none" stroke="#b5a998" strokeWidth={2} strokeDasharray="6 6" />
        </g>
      );
    case "window":
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="#fcfbf8" stroke="#9fb3c2" strokeWidth={2} />
          <line x1={x0} y1={0} x2={w / 2} y2={0} stroke="#9fb3c2" strokeWidth={2} />
        </g>
      );
    case "wall":
      return <rect x={x0} y={y0} width={w} height={h} fill="#b5a998" />;
    case "pillar":
      return <rect x={x0} y={y0} width={w} height={h} fill="#cfc4b5" stroke="#b5a998" strokeWidth={3} />;
    case "plant": {
      const r = Math.min(w, h) / 2;
      return (
        <g>
          <circle r={r} fill="#dfe8dc" stroke="#a9bfa5" strokeWidth={2} />
          {Array.from({ length: 6 }).map((_, i) => {
            const a = (i / 6) * 360;
            return <ellipse key={i} cx={0} cy={-r * 0.45} rx={r * 0.2} ry={r * 0.45} fill="#b9cdb4" transform={`rotate(${a})`} />;
          })}
          <circle r={r * 0.18} fill="#9db596" />
        </g>
      );
    }
    case "cake": {
      const r = Math.min(w, h) / 2;
      return (
        <g>
          <circle r={r} fill="#ffffff" stroke="#c9bfb1" strokeWidth={2.5} />
          <circle r={r * 0.55} fill="#f6e6dc" stroke="#e0bfa9" strokeWidth={2} />
          <circle r={r * 0.3} fill="#fbf1eb" stroke="#e0bfa9" strokeWidth={1.5} />
          <ElementLabel text={label} rotation={obj.rotation} size={14} y={r + 16} />
        </g>
      );
    }
    case "gifts":
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="#ffffff" stroke="#c9bfb1" strokeWidth={2.5} rx={4} />
          {[-1, 0, 1].map((i) => (
            <g key={i} transform={`translate(${(i * w) / 3.4} 0)`}>
              <rect x={-12} y={-12} width={24} height={24} fill="#f6e6dc" stroke="#d9b49c" strokeWidth={2} />
              <line x1={0} y1={-12} x2={0} y2={12} stroke="#d9b49c" strokeWidth={2} />
            </g>
          ))}
          <ElementLabel text={label} rotation={obj.rotation} size={14} y={h / 2 + 16} />
        </g>
      );
    default:
      return (
        <g>
          <rect x={x0} y={y0} width={w} height={h} fill="#f5f1ea" stroke="#c2b6a5" strokeWidth={2.5} strokeDasharray="10 6" rx={4} />
          <ElementLabel text={label} rotation={obj.rotation} size={lblSize} />
        </g>
      );
  }
}

/* ───────────── Tables & chairs ───────────── */

export function tableSurfacePath(shape: TableShape, w: number, h: number) {
  if (shape === "halfround") {
    const r = w / 2;
    return `M ${-r} ${-h / 2} L ${r} ${-h / 2} A ${r} ${r} 0 0 1 ${-r} ${-h / 2} Z`;
  }
  return null;
}

function TableSurface({ obj, paint }: { obj: PlanObject; paint: (typeof TABLE_STYLE_PAINT)[string] }) {
  const { w, h } = obj;
  const shape = obj.shape as TableShape;
  const stroke = { stroke: paint.stroke, strokeWidth: 2.5 };
  if (shape === "round" || shape === "oval") {
    return (
      <g>
        <ellipse rx={w / 2} ry={h / 2} fill={paint.fill} {...stroke} />
        <ellipse rx={Math.max(4, w / 2 - 9)} ry={Math.max(4, h / 2 - 9)} fill="none" stroke={paint.inner} strokeWidth={1.6} />
      </g>
    );
  }
  if (shape === "halfround") {
    const d = tableSurfacePath(shape, w, h)!;
    return <path d={d} fill={paint.fill} {...stroke} />;
  }
  return (
    <g>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={4} fill={paint.fill} {...stroke} />
      <rect x={-w / 2 + 8} y={-h / 2 + 8} width={Math.max(2, w - 16)} height={Math.max(2, h - 16)} rx={2} fill="none" stroke={paint.inner} strokeWidth={1.6} />
    </g>
  );
}

export function Chair({
  seat,
  number,
  occupant,
  highlighted,
  isDropTarget,
  conflict,
  showNumber,
}: {
  seat: Seat;
  number: number;
  occupant?: Occupant;
  highlighted?: boolean;
  isDropTarget?: boolean;
  conflict?: boolean;
  showNumber: boolean;
}) {
  const unavailable = seat.status === "unavailable";
  const reserved = seat.status === "reserved";
  let fill = "#ffffff";
  let stroke = "#c9bfb1";
  let text = "#a2978a";
  if (occupant) {
    fill = occupant.ghost ? "#fbf1eb" : occupant.color ?? "#dce7e1";
    stroke = occupant.ghost ? "#cf8458" : occupant.tentative ? "#c9a75a" : "#5f8a73";
    text = "#264637";
  }
  if (unavailable) {
    fill = "url(#omz-seat-off)";
    stroke = "#cfc5b7";
  }
  if (highlighted) {
    stroke = "#b9663b";
  }
  if (conflict) stroke = "#a8473c";
  if (isDropTarget) {
    fill = "#eef3f0";
    stroke = "#2f5643";
  }
  return (
    <g>
      {(highlighted || isDropTarget) && <rect x={-CHAIR_W / 2 - 8} y={-CHAIR_D / 2 - 8} width={CHAIR_W + 16} height={CHAIR_D + 16} rx={14} fill="none" stroke={isDropTarget ? "#2f5643" : "#b9663b"} strokeWidth={3} opacity={0.55} />}
      <rect
        x={-CHAIR_W / 2}
        y={-CHAIR_D / 2}
        width={CHAIR_W}
        height={CHAIR_D}
        rx={9}
        fill={fill}
        stroke={stroke}
        strokeWidth={occupant || highlighted || isDropTarget || conflict ? 2.6 : 1.8}
        strokeDasharray={reserved && !occupant ? "6 4" : occupant?.ghost ? "5 3" : undefined}
      />
      {/* backrest */}
      <rect x={-CHAIR_W / 2 + 5} y={-CHAIR_D / 2 + 3} width={CHAIR_W - 10} height={7} rx={3.5} fill={unavailable ? "#ddd5c9" : occupant ? stroke : "#e3dcd1"} opacity={occupant ? 0.55 : 1} />
      {showNumber && !unavailable && (
        <text y={5} transform={`rotate(0)`} textAnchor="middle" dominantBaseline="central" fontSize={13} fontWeight={600} fill={text} style={{ fontFamily: "var(--font-sans)", pointerEvents: "none" }}>
          {number}
        </text>
      )}
      {seat.locked && <circle cx={CHAIR_W / 2 - 3} cy={-CHAIR_D / 2 + 3} r={6} fill="#5f584f" stroke="#fff" strokeWidth={1.5} />}
    </g>
  );
}

export function TableView({ obj, opts, selected }: { obj: PlanObject; opts: RenderOptions; selected?: boolean }) {
  const paint = TABLE_STYLE_PAINT[obj.style] ?? TABLE_STYLE_PAINT.linen;
  const placements = computeSeatPlacements(obj.shape as TableShape, obj.w, obj.h, obj.seatConfig ?? {});
  const byKey = new Map(placements.map((p) => [`${p.side}:${p.index}`, p]));
  const seats = obj.seats.map((s) => ({ seat: s, p: byKey.get(`${s.side}:${s.index}`) })).filter((x) => x.p);
  const usable = obj.seats.filter((s) => s.status !== "unavailable").length;
  const taken = obj.seats.filter((s) => opts.occupants[s.id] && !opts.occupants[s.id]?.ghost).length;
  const name = tableDisplayName(obj);
  const labelRot = -obj.rotation;
  const fontSize = Math.max(13, Math.min(24, Math.min(obj.w, obj.h) * 0.2));

  return (
    <g>
      {seats.map(({ seat, p }) => (
        <g
          key={seat.id}
          transform={`translate(${p!.x} ${p!.y}) rotate(${p!.angle})`}
          data-seat-id={seat.id}
          data-object-id={obj.id}
          style={opts.interactive ? { cursor: "pointer" } : undefined}
        >
          <Chair
            seat={seat}
            number={p!.number}
            occupant={opts.occupants[seat.id]}
            highlighted={opts.highlight?.has(seat.id)}
            isDropTarget={opts.dropTarget === seat.id}
            conflict={opts.conflictSeats?.has(seat.id)}
            showNumber={opts.showSeatNumbers ?? true}
          />
        </g>
      ))}
      <g data-object-id={obj.id}>
        <TableSurface obj={obj} paint={paint} />
        {selected && <TableSelectionRing obj={obj} />}
        <g transform={`rotate(${labelRot}) ${obj.shape === "halfround" ? `translate(0 ${-obj.h * 0.08})` : ""}`} style={{ pointerEvents: "none" }}>
          <text textAnchor="middle" y={-fontSize * 0.15} fontSize={fontSize} fontWeight={650} fill={paint.text} style={{ fontFamily: "var(--font-sans)" }}>
            {name.length > 18 ? name.slice(0, 17) + "…" : name}
          </text>
          <text textAnchor="middle" y={fontSize * 1.05} fontSize={fontSize * 0.72} fill={paint.sub} style={{ fontFamily: "var(--font-sans)" }}>
            {taken}/{usable}
          </text>
        </g>
      </g>
    </g>
  );
}

function TableSelectionRing({ obj }: { obj: PlanObject }) {
  const pad = 6;
  if (obj.shape === "round" || obj.shape === "oval") return <ellipse rx={obj.w / 2 + pad} ry={obj.h / 2 + pad} fill="none" stroke="#2f5643" strokeWidth={2.5} strokeDasharray="8 6" />;
  return <rect x={-obj.w / 2 - pad} y={-obj.h / 2 - pad} width={obj.w + pad * 2} height={obj.h + pad * 2} fill="none" stroke="#2f5643" strokeWidth={2.5} strokeDasharray="8 6" rx={6} />;
}

/** Guest names drawn radially outside each chair, always readable left-to-right. */
export function NameLabels({ obj, occupants, highlight }: { obj: PlanObject; occupants: RenderOptions["occupants"]; highlight?: Set<string> }) {
  const placements = computeSeatPlacements(obj.shape as TableShape, obj.w, obj.h, obj.seatConfig ?? {});
  const byKey = new Map(placements.map((p) => [`${p.side}:${p.index}`, p]));
  return (
    <g style={{ pointerEvents: "none" }}>
      {obj.seats.map((seat) => {
        const occ = occupants[seat.id];
        const p = byKey.get(`${seat.side}:${seat.index}`);
        if (!occ || !occ.name || !p) return null;
        // Outward direction = chair angle - 90° (angle 0 means the chair is above the table).
        const outward = p.angle + obj.rotation - 90;
        const local = rotatePoint(p.x, p.y, obj.rotation);
        const dist = CHAIR_D / 2 + 10;
        const rad = (outward * Math.PI) / 180;
        const lx = Math.round((obj.x + local.x + Math.cos(rad) * dist) * 100) / 100;
        const ly = Math.round((obj.y + local.y + Math.sin(rad) * dist) * 100) / 100;
        const norm = ((outward % 360) + 360) % 360;
        const flip = norm > 90 && norm <= 270;
        const rot = flip ? outward + 180 : outward;
        const isMine = highlight?.has(seat.id);
        return (
          <text
            key={seat.id}
            x={lx}
            y={ly}
            transform={`rotate(${rot} ${lx} ${ly})`}
            textAnchor={flip ? "end" : "start"}
            dominantBaseline="central"
            fontSize={15}
            fontWeight={isMine ? 700 : 550}
            fill={occ.ghost ? "#9a512e" : isMine ? "#9a512e" : "#3d3832"}
            stroke="#fcfbf8"
            strokeWidth={4}
            paintOrder="stroke"
            fontStyle={occ.ghost ? "italic" : undefined}
            style={{ fontFamily: "var(--font-sans)" }}
          >
            {shortName(occ.name, 16)}
          </text>
        );
      })}
    </g>
  );
}

/** Complete static rendering of a plan (used for guests, previews and print). */
export function StaticPlan({
  room,
  objects,
  opts,
  showGrid = false,
}: {
  room: Room;
  objects: PlanObject[];
  opts: RenderOptions;
  showGrid?: boolean;
}) {
  const sorted = [...objects].sort((a, b) => (a.kind === b.kind ? a.z - b.z : a.kind === "element" ? -1 : 1));
  return (
    <>
      <RoomLayer room={room} showGrid={showGrid} />
      {sorted.map((o) => (
        <g key={o.id} transform={`translate(${o.x} ${o.y}) rotate(${o.rotation})`}>
          {o.kind === "table" ? <TableView obj={o} opts={opts} /> : <ElementShapeView obj={o} />}
        </g>
      ))}
      {opts.showNames !== false &&
        sorted.filter((o) => o.kind === "table").map((o) => <NameLabels key={`n-${o.id}`} obj={o} occupants={opts.occupants} highlight={opts.highlight} />)}
    </>
  );
}
