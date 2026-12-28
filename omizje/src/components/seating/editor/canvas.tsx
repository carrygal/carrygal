"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { CHAIR_D, CHAIR_GAP, minimumTableSize, objectBounds, rotatePoint, worldSeats } from "@/lib/seating/geometry";
import { normAngle, setPositions, snap, updateObject } from "@/lib/seating/ops";
import type { PlanDoc, PlanObject, TableShape } from "@/lib/seating/types";
import { isWallMounted } from "@/lib/seating/types";
import { ElementShapeView, NameLabels, RoomLayer, TableView, type Occupant, type RenderOptions } from "../plan-render";
import type { usePanZoom } from "../use-pan-zoom";
import type { PlanStore } from "./use-plan-store";
import { cn } from "@/lib/utils";

type PanZoom = ReturnType<typeof usePanZoom>;
type Pt = { x: number; y: number };

type Gesture =
  | { kind: "pan"; pid: number; x: number; y: number; sx: number; sy: number; moved: boolean; tapClears: boolean }
  | { kind: "marquee"; pid: number; start: Pt; cur: Pt; additive: boolean; base: Set<string>; moved: boolean }
  | { kind: "move"; pid: number; sx: number; sy: number; start: Pt; primary: string; ids: string[]; origins: Map<string, Pt>; origRotation: number; moved: boolean; collapseTo: string | null }
  | { kind: "rotate"; pid: number; id: string; center: Pt }
  | { kind: "resize"; pid: number; id: string; hx: number; hy: number; orig: PlanObject; pad: number }
  | { kind: "seat"; pid: number; sx: number; sy: number; seatId: string; objectId: string; attendeeId: string | null; pointerType: string };

export type Guide = { axis: "x" | "y"; v: number };

export interface CanvasProps {
  store: PlanStore;
  doc: PlanDoc;
  pz: PanZoom;
  containerRef: React.RefObject<HTMLDivElement | null>;
  occupants: Record<string, Occupant | undefined>;
  selection: Set<string>;
  onSelectionChange: (s: Set<string>) => void;
  tool: "select" | "hand";
  layoutLocked: boolean;
  dropTarget: string | null;
  highlight: Set<string>;
  conflictSeats: Set<string>;
  showNames: boolean;
  showNumbers: boolean;
  armed: boolean;
  onSeatTap: (seatId: string, clientX: number, clientY: number) => void;
  onSeatGuestDrag: (seatId: string, attendeeId: string, clientX: number, clientY: number) => void;
  onBackgroundTap: () => void;
  onGestureStart: () => void;
  onObjectDoubleClick: (id: string) => void;
}

const isTable = (o: PlanObject) => o.kind === "table";

export function EditorCanvas(props: CanvasProps) {
  const { doc, pz, containerRef, store, selection, tool, layoutLocked } = props;
  const gesture = useRef<Gesture | null>(null);
  const [marquee, setMarquee] = useState<{ a: Pt; b: Pt } | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [readout, setReadout] = useState<{ text: string; at: Pt } | null>(null);
  const [panning, setPanning] = useState(false);
  const space = useRef(false);
  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });

  // Space bar held = temporary hand tool.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTyping(e.target)) return;
      space.current = true;
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") space.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const endGesture = useCallback(() => {
    gesture.current = null;
    setMarquee(null);
    setGuides([]);
    setReadout(null);
    setPanning(false);
  }, []);

  const abortGesture = useCallback(() => {
    const g = gesture.current;
    if (g && (g.kind === "move" || g.kind === "rotate" || g.kind === "resize")) store.cancelPreview();
    endGesture();
  }, [store, endGesture]);

  /* ───────────── pointer handling ───────────── */

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = propsRef.current;
    if (e.button === 2) return;
    if (e.pointerType === "touch" && !e.isPrimary) {
      abortGesture();
      return;
    }
    if (pz.isPinching()) return;
    p.onGestureStart();
    const target = e.target as Element;
    const world = pz.screenToWorld(e.clientX, e.clientY);
    const base = { pid: e.pointerId };

    if (tool === "hand" || space.current || e.button === 1) {
      gesture.current = { kind: "pan", ...base, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, tapClears: false };
      setPanning(true);
      return;
    }

    const handle = target.closest("[data-handle]");
    if (handle && !layoutLocked) {
      const id = handle.getAttribute("data-for")!;
      const obj = p.doc.objects.find((o) => o.id === id);
      if (!obj || obj.locked) return;
      if (handle.getAttribute("data-handle") === "rotate") {
        gesture.current = { kind: "rotate", ...base, id, center: { x: obj.x, y: obj.y } };
      } else {
        const pad = isTable(obj) && obj.seats.length ? CHAIR_GAP + CHAIR_D : 0;
        gesture.current = { kind: "resize", ...base, id, hx: Number(handle.getAttribute("data-hx")), hy: Number(handle.getAttribute("data-hy")), orig: obj, pad };
      }
      return;
    }

    const seatEl = target.closest("[data-seat-id]");
    // Chairs are small on a phone: a touch near one (or any tap while a guest is waiting for a seat) picks the nearest chair.
    const near =
      !seatEl && (e.pointerType !== "mouse" || p.armed) && (p.armed || !target.closest("[data-object-id]"))
        ? nearestSeat(p.doc.objects, world, (e.pointerType === "mouse" ? 14 : 24) / pz.view.scale)
        : null;
    if (seatEl || near) {
      const seatId = seatEl ? seatEl.getAttribute("data-seat-id")! : near!.seatId;
      gesture.current = {
        kind: "seat",
        ...base,
        sx: e.clientX,
        sy: e.clientY,
        seatId,
        objectId: seatEl ? seatEl.getAttribute("data-object-id")! : near!.objectId,
        attendeeId: p.doc.assignments[seatId] ?? null,
        pointerType: e.pointerType,
      };
      return;
    }

    const objEl = target.closest("[data-object-id]");
    if (objEl) {
      startMove(objEl.getAttribute("data-object-id")!, e.pointerId, e.clientX, e.clientY, world, e.shiftKey || e.metaKey || e.ctrlKey);
      return;
    }

    if (e.pointerType === "touch" || layoutLocked) {
      gesture.current = { kind: "pan", ...base, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, tapClears: true };
      return;
    }
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    gesture.current = { kind: "marquee", ...base, start: world, cur: world, additive, base: additive ? new Set(selection) : new Set(), moved: false };
  };

  function startMove(id: string, pid: number, cx: number, cy: number, world: Pt, toggle: boolean) {
    const p = propsRef.current;
    let sel = new Set(p.selection);
    let collapseTo: string | null = null;
    if (toggle) {
      if (sel.has(id)) sel.delete(id);
      else sel.add(id);
    } else if (!sel.has(id)) sel = new Set([id]);
    else if (sel.size > 1) collapseTo = id; // a click without drag selects just this one
    p.onSelectionChange(sel);
    if (layoutLocked || !sel.has(id)) return;
    const movable = p.doc.objects.filter((o) => sel.has(o.id) && !o.locked);
    if (!movable.length) return;
    const primary = p.doc.objects.find((o) => o.id === id)!;
    gesture.current = {
      kind: "move",
      pid,
      sx: cx,
      sy: cy,
      start: world,
      primary: id,
      ids: movable.map((o) => o.id),
      origins: new Map(movable.map((o) => [o.id, { x: o.x, y: o.y }])),
      origRotation: primary.rotation,
      moved: false,
      collapseTo,
    };
  }

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const g = gesture.current;
      if (!g || e.pointerId !== g.pid) return;
      if (pz.isPinching()) {
        abortGesture();
        return;
      }
      const p = propsRef.current;
      const world = pz.screenToWorld(e.clientX, e.clientY);
      switch (g.kind) {
        case "pan": {
          if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 4) {
            g.moved = true;
            setPanning(true);
          }
          pz.panBy(e.clientX - g.x, e.clientY - g.y);
          g.x = e.clientX;
          g.y = e.clientY;
          break;
        }
        case "marquee": {
          g.cur = world;
          if (!g.moved && Math.hypot(world.x - g.start.x, world.y - g.start.y) * pz.view.scale > 4) g.moved = true;
          if (!g.moved) break;
          setMarquee({ a: g.start, b: world });
          const r = rectOf(g.start, world);
          const hits = p.doc.objects.filter((o) => {
            const b = objectBounds(o);
            return b.minX < r.maxX && b.maxX > r.minX && b.minY < r.maxY && b.maxY > r.minY;
          });
          const next = new Set(g.base);
          for (const h of hits) next.add(h.id);
          p.onSelectionChange(next);
          break;
        }
        case "move": {
          if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 4) break;
          g.moved = true;
          const o = g.origins.get(g.primary)!;
          const primary = p.doc.objects.find((x) => x.id === g.primary)!;
          let nx = o.x + (world.x - g.start.x);
          let ny = o.y + (world.y - g.start.y);
          const free = e.altKey;
          const gl: Guide[] = [];
          let rotation: number | null = null;
          if (!free && g.ids.length === 1 && isWallMounted(primary.shape)) {
            const w = wallSnap(p.doc, nx, ny);
            if (w) {
              nx = w.x;
              ny = w.y;
              rotation = w.rotation;
            }
          }
          if (!free && rotation === null) {
            const threshold = 8 / pz.view.scale;
            const others = p.doc.objects.filter((x) => !g.origins.has(x.id));
            let bx = threshold;
            let by = threshold;
            let gx: number | null = null;
            let gy: number | null = null;
            for (const x of others) {
              if (Math.abs(x.x - nx) < bx) {
                bx = Math.abs(x.x - nx);
                gx = x.x;
              }
              if (Math.abs(x.y - ny) < by) {
                by = Math.abs(x.y - ny);
                gy = x.y;
              }
            }
            if (gx !== null) {
              nx = gx;
              gl.push({ axis: "x", v: gx });
            } else nx = snap(nx, p.doc.room.gridSize, p.doc.room.snap);
            if (gy !== null) {
              ny = gy;
              gl.push({ axis: "y", v: gy });
            } else ny = snap(ny, p.doc.room.gridSize, p.doc.room.snap);
          }
          const dx = nx - o.x;
          const dy = ny - o.y;
          const pos = new Map<string, Pt>();
          for (const [id, og] of g.origins) pos.set(id, { x: Math.round(og.x + dx), y: Math.round(og.y + dy) });
          store.preview((d) => {
            let next = setPositions(d, pos);
            if (rotation !== null) next = { ...next, objects: next.objects.map((x) => (x.id === g.primary ? { ...x, rotation: rotation! } : x)) };
            else if (isWallMounted(primary.shape)) next = { ...next, objects: next.objects.map((x) => (x.id === g.primary ? { ...x, rotation: g.origRotation } : x)) };
            return next;
          });
          setGuides(gl);
          break;
        }
        case "rotate": {
          let a = (Math.atan2(world.y - g.center.y, world.x - g.center.x) * 180) / Math.PI + 90;
          if (!e.shiftKey) a = Math.round(a / 15) * 15;
          a = normAngle(a);
          store.preview((d) => updateObject(d, g.id, { rotation: a }).doc);
          setReadout({ text: `${Math.round(a)}°`, at: world });
          break;
        }
        case "resize": {
          const o = g.orig;
          const local = rotatePoint(world.x - o.x, world.y - o.y, -o.rotation);
          const ax = -g.hx * (o.w / 2 + g.pad);
          const ay = -g.hy * (o.h / 2 + g.pad);
          let w = g.hx ? Math.abs(local.x - ax) - 2 * g.pad : o.w;
          let h = g.hy ? Math.abs(local.y - ay) - 2 * g.pad : o.h;
          const step = e.altKey ? 1 : 10;
          w = Math.max(10, Math.round(w / step) * step);
          h = Math.max(10, Math.round(h / step) * step);
          if (isTable(o)) {
            const min = minimumTableSize(o.shape as TableShape, o.seatConfig ?? {});
            w = Math.max(w, min.w);
            h = Math.max(h, min.h);
            if (o.shape === "round") w = h = Math.max(g.hx ? w : 0, g.hy ? h : 0, min.w);
            if (o.shape === "square" && e.shiftKey) w = h = Math.max(w, h);
          } else if (e.shiftKey && g.hx && g.hy) {
            const k = Math.max(w / o.w, h / o.h);
            w = Math.round(o.w * k);
            h = Math.round(o.h * k);
          }
          const cxLocal = g.hx ? ax + g.hx * (w / 2 + g.pad) : 0;
          const cyLocal = g.hy ? ay + g.hy * (h / 2 + g.pad) : 0;
          const c = rotatePoint(cxLocal, cyLocal, o.rotation);
          store.preview((d) => updateObject(d, g.id, { w, h, x: Math.round(o.x + c.x), y: Math.round(o.y + c.y) }).doc);
          setReadout({ text: `${w} × ${h} cm`, at: world });
          break;
        }
        case "seat": {
          if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 6) break;
          if (g.attendeeId) {
            if (g.pointerType === "touch" && layoutLocked) {
              gesture.current = { kind: "pan", pid: g.pid, x: e.clientX, y: e.clientY, sx: g.sx, sy: g.sy, moved: true, tapClears: false };
              break;
            }
            const { seatId, attendeeId } = g;
            gesture.current = null;
            p.onSeatGuestDrag(seatId, attendeeId, e.clientX, e.clientY);
            break;
          }
          if (layoutLocked) {
            gesture.current = { kind: "pan", pid: g.pid, x: e.clientX, y: e.clientY, sx: g.sx, sy: g.sy, moved: true, tapClears: false };
            break;
          }
          // Dragging an empty chair moves its table.
          const startWorld = pz.screenToWorld(g.sx, g.sy);
          startMove(g.objectId, g.pid, g.sx, g.sy, startWorld, false);
          break;
        }
      }
    };
    const up = (e: PointerEvent) => {
      const g = gesture.current;
      if (!g || e.pointerId !== g.pid) return;
      const p = propsRef.current;
      switch (g.kind) {
        case "pan":
          if (!g.moved && g.tapClears) {
            p.onSelectionChange(new Set());
            p.onBackgroundTap();
          }
          break;
        case "marquee":
          if (!g.moved && !g.additive) {
            p.onSelectionChange(new Set());
            p.onBackgroundTap();
          }
          break;
        case "move":
          if (g.moved) store.commit(store.docRef.current);
          else if (g.collapseTo) p.onSelectionChange(new Set([g.collapseTo]));
          break;
        case "rotate":
        case "resize":
          store.commit(store.docRef.current);
          break;
        case "seat":
          p.onSeatTap(g.seatId, e.clientX, e.clientY);
          break;
      }
      endGesture();
    };
    const cancel = (e: PointerEvent) => {
      if (gesture.current && e.pointerId === gesture.current.pid) abortGesture();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && gesture.current) {
        abortGesture();
        e.stopPropagation();
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
    };
  }, [pz, store, abortGesture, endGesture, layoutLocked]);

  /* ───────────── rendering ───────────── */

  const elements = doc.objects.filter((o) => !isTable(o)).sort((a, b) => a.z - b.z);
  const tables = doc.objects.filter(isTable).sort((a, b) => a.z - b.z);
  const single = selection.size === 1 ? doc.objects.find((o) => selection.has(o.id)) : undefined;
  const scale = pz.view.scale;
  const opts: RenderOptions = {
    occupants: props.occupants,
    highlight: props.highlight,
    dropTarget: props.dropTarget,
    conflictSeats: props.conflictSeats,
    showSeatNumbers: props.showNumbers,
    interactive: true,
  };

  const cursor = tool === "hand" || panning ? (panning ? "cursor-grabbing" : "cursor-grab") : props.armed ? "cursor-copy" : "cursor-default";

  return (
    <div
      ref={containerRef}
      className={cn("absolute inset-0 touch-none select-none outline-none", cursor)}
      onPointerDown={onPointerDown}
      onDoubleClick={(e) => {
        const el = (e.target as Element).closest("[data-object-id]");
        if (el && !(e.target as Element).closest("[data-seat-id]")) props.onObjectDoubleClick(el.getAttribute("data-object-id")!);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg className="size-full" role="application" aria-label="Urejevalnik sedežnega reda">
        <g transform={`translate(${pz.view.tx} ${pz.view.ty}) scale(${scale})`}>
          <RoomLayer room={doc.room} showGrid={doc.room.showGrid} />
          {elements.map((o) => (
            <ElementNode key={o.id} obj={o} selected={selection.has(o.id)} movable={!layoutLocked && !o.locked} />
          ))}
          {tables.map((o) => (
            <TableNode key={o.id} obj={o} selected={selection.has(o.id)} opts={opts} sig={tableSig(o, opts)} movable={!layoutLocked && !o.locked} />
          ))}
          {props.showNames &&
            tables.map((o) => <NamesNode key={`n-${o.id}`} obj={o} occupants={props.occupants} highlight={props.highlight} sig={tableSig(o, opts)} />)}
          {doc.objects
            .filter((o) => selection.has(o.id) && o.locked)
            .map((o) => (
              <LockBadge key={`l-${o.id}`} obj={o} scale={scale} />
            ))}
          {single && !single.locked && !layoutLocked && <Handles obj={single} scale={scale} />}
          {guides.map((g, i) =>
            g.axis === "x" ? (
              <line key={i} x1={g.v} x2={g.v} y1={-2000} y2={doc.room.height + 2000} stroke="#b9663b" strokeWidth={1.2 / scale} strokeDasharray={`${6 / scale} ${4 / scale}`} />
            ) : (
              <line key={i} y1={g.v} y2={g.v} x1={-2000} x2={doc.room.width + 2000} stroke="#b9663b" strokeWidth={1.2 / scale} strokeDasharray={`${6 / scale} ${4 / scale}`} />
            ),
          )}
          {marquee && (() => {
            const r = rectOf(marquee.a, marquee.b);
            return <rect x={r.minX} y={r.minY} width={r.maxX - r.minX} height={r.maxY - r.minY} fill="rgb(47 86 67 / 0.06)" stroke="#2f5643" strokeWidth={1 / scale} strokeDasharray={`${4 / scale} ${3 / scale}`} />;
          })()}
        </g>
      </svg>
      {readout && (
        <div
          className="pointer-events-none absolute rounded-sm bg-ink px-1.5 py-0.5 text-[11px] font-medium tabular text-white shadow-md"
          style={{ left: readout.at.x * scale + pz.view.tx + 14, top: readout.at.y * scale + pz.view.ty + 14 }}
        >
          {readout.text}
        </div>
      )}
    </div>
  );
}

/* ───────────── nodes ───────────── */

function tableSig(o: PlanObject, opts: RenderOptions) {
  let s = "";
  for (const seat of o.seats) {
    const occ = opts.occupants[seat.id];
    s += `${seat.id.slice(0, 4)}${occ ? `${occ.name}|${occ.color ?? ""}|${occ.ghost ? 1 : 0}|${occ.tentative ? 1 : 0}` : "-"}${opts.highlight?.has(seat.id) ? "h" : ""}${opts.conflictSeats?.has(seat.id) ? "c" : ""}${opts.dropTarget === seat.id ? "d" : ""};`;
  }
  return s + (opts.showSeatNumbers ? "n" : "");
}

const TableNode = memo(
  function TableNode({ obj, selected, opts, movable }: { obj: PlanObject; selected: boolean; opts: RenderOptions; sig: string; movable: boolean }) {
    return (
      <g transform={`translate(${obj.x} ${obj.y}) rotate(${obj.rotation})`} style={{ cursor: movable ? "move" : "pointer" }}>
        <TableView obj={obj} opts={opts} selected={selected} />
      </g>
    );
  },
  (a, b) => a.obj === b.obj && a.selected === b.selected && a.sig === b.sig && a.movable === b.movable,
);

const NamesNode = memo(
  function NamesNode({ obj, occupants, highlight }: { obj: PlanObject; occupants: Record<string, Occupant | undefined>; highlight: Set<string>; sig: string }) {
    return <NameLabels obj={obj} occupants={occupants} highlight={highlight} />;
  },
  (a, b) => a.obj === b.obj && a.sig === b.sig,
);

const ElementNode = memo(function ElementNode({ obj, selected, movable }: { obj: PlanObject; selected: boolean; movable: boolean }) {
  return (
    <g transform={`translate(${obj.x} ${obj.y}) rotate(${obj.rotation})`} data-object-id={obj.id} style={{ cursor: movable ? "move" : "pointer" }}>
      {/* invisible hit area so thin elements (windows, walls) are easy to grab */}
      <rect x={-obj.w / 2 - 6} y={-obj.h / 2 - 6} width={obj.w + 12} height={obj.h + 12} fill="transparent" />
      <ElementShapeView obj={obj} />
      {selected && <rect x={-obj.w / 2 - 5} y={-obj.h / 2 - 5} width={obj.w + 10} height={obj.h + 10} fill="none" stroke="#2f5643" strokeWidth={2.5} strokeDasharray="8 6" rx={4} />}
    </g>
  );
});

function LockBadge({ obj, scale }: { obj: PlanObject; scale: number }) {
  const b = objectBounds(obj);
  const s = 1 / scale;
  return (
    <g transform={`translate(${b.maxX} ${b.minY}) scale(${s})`} style={{ pointerEvents: "none" }}>
      <circle r={11} fill="#5f584f" stroke="#fff" strokeWidth={2} />
      <rect x={-4.5} y={-1.5} width={9} height={7} rx={1.5} fill="#fff" />
      <path d="M -2.8 -1.5 V -3.8 A 2.8 2.8 0 0 1 2.8 -3.8 V -1.5" fill="none" stroke="#fff" strokeWidth={1.6} />
    </g>
  );
}

function Handles({ obj, scale }: { obj: PlanObject; scale: number }) {
  const pad = isTable(obj) && obj.seats.length ? CHAIR_GAP + CHAIR_D : 0;
  const hw = obj.w / 2 + pad;
  const hh = obj.h / 2 + pad;
  const s = 1 / scale;
  const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const size = (coarse ? 14 : 9) * s;
  const keepRatio = obj.shape === "round";
  const handles: [number, number][] = keepRatio
    ? [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]
    : [
        [-1, -1],
        [0, -1],
        [1, -1],
        [1, 0],
        [1, 1],
        [0, 1],
        [-1, 1],
        [-1, 0],
      ];
  const rotY = -hh - 34 * s;
  const cursorFor = (hx: number, hy: number) => {
    const a = normAngle((Math.atan2(hy, hx) * 180) / Math.PI + obj.rotation);
    const k = Math.round(a / 45) % 4;
    return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][k];
  };
  return (
    <g transform={`translate(${obj.x} ${obj.y}) rotate(${obj.rotation})`}>
      <rect x={-hw} y={-hh} width={hw * 2} height={hh * 2} fill="none" stroke="#2f5643" strokeWidth={1.2 * s} style={{ pointerEvents: "none" }} />
      <line x1={0} y1={-hh} x2={0} y2={rotY} stroke="#2f5643" strokeWidth={1.2 * s} style={{ pointerEvents: "none" }} />
      <g data-handle="rotate" data-for={obj.id} style={{ cursor: "grab" }}>
        <circle cx={0} cy={rotY} r={size * 1.4} fill="transparent" />
        <circle cx={0} cy={rotY} r={size * 0.62} fill="#fff" stroke="#2f5643" strokeWidth={1.6 * s} />
        <path
          d={`M ${-size * 0.3} ${rotY - size * 0.05} A ${size * 0.3} ${size * 0.3} 0 1 1 ${size * 0.05} ${rotY + size * 0.3}`}
          fill="none"
          stroke="#2f5643"
          strokeWidth={1.3 * s}
          style={{ pointerEvents: "none" }}
        />
      </g>
      {handles.map(([hx, hy]) => (
        <g key={`${hx}${hy}`} data-handle="resize" data-for={obj.id} data-hx={hx} data-hy={hy} style={{ cursor: cursorFor(hx, hy) }}>
          <rect x={hx * hw - size} y={hy * hh - size} width={size * 2} height={size * 2} fill="transparent" />
          <rect x={hx * hw - size / 2} y={hy * hh - size / 2} width={size} height={size} rx={2 * s} fill="#fff" stroke="#2f5643" strokeWidth={1.6 * s} />
        </g>
      ))}
    </g>
  );
}

/* ───────────── helpers ───────────── */

function rectOf(a: Pt, b: Pt) {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
}

/** Doors, windows and entrances snap onto the nearest wall and turn to face into the room. */
export function wallSnap(doc: PlanDoc, x: number, y: number) {
  const { width, height } = doc.room;
  const T = 6; // half of the wall stroke drawn outside the room
  const walls = [
    { d: Math.abs(y), x: clamp(x, 0, width), y: -T, rotation: 0 },
    { d: Math.abs(width - x), x: width + T, y: clamp(y, 0, height), rotation: 90 },
    { d: Math.abs(height - y), x: clamp(x, 0, width), y: height + T, rotation: 180 },
    { d: Math.abs(x), x: -T, y: clamp(y, 0, height), rotation: 270 },
  ].sort((a, b) => a.d - b.d);
  return walls[0].d < 80 ? walls[0] : null;
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

export function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/** Closest chair to a world point within `radius` (world units), skipping chairs of hidden or unavailable seats. */
function nearestSeat(objects: PlanObject[], pt: Pt, radius: number) {
  let best: { seatId: string; objectId: string; d: number } | null = null;
  for (const o of objects) {
    if (o.kind !== "table") continue;
    const b = objectBounds(o);
    if (pt.x < b.minX - radius || pt.x > b.maxX + radius || pt.y < b.minY - radius || pt.y > b.maxY + radius) continue;
    for (const ws of worldSeats(o)) {
      if (ws.seat.status === "unavailable") continue;
      const d = Math.hypot(ws.x - pt.x, ws.y - pt.y) - CHAIR_D / 2;
      if (d <= radius && (!best || d < best.d)) best = { seatId: ws.seat.id, objectId: o.id, d };
    }
  }
  return best;
}
