"use client";

import { useEffect, useMemo, useRef } from "react";
import { LocateFixed, Maximize2, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PlanObject, Room } from "@/lib/seating/types";
import { unionBounds } from "@/lib/seating/geometry";
import { StaticPlan, type Occupant } from "./plan-render";
import { usePanZoom } from "./use-pan-zoom";
import { cn } from "@/lib/utils";

/** Read-only, pannable and zoomable plan. */
export function PlanViewer({
  room,
  objects,
  occupants,
  highlight,
  focus,
  className,
}: {
  room: Room;
  objects: PlanObject[];
  occupants: Record<string, Occupant | undefined>;
  highlight?: Set<string>;
  /** seats to frame on first view (e.g. the guest's own); the whole plan stays one tap away */
  focus?: Set<string>;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { view, zoomAt, fit, panBy, isPinching } = usePanZoom(ref, { wheel: "passthrough" });
  const bounds = useMemo(() => {
    const b = unionBounds(objects);
    const roomB = { minX: 0, minY: 0, maxX: room.width, maxY: room.height };
    return b ? { minX: Math.min(b.minX, 0), minY: Math.min(b.minY, 0), maxX: Math.max(b.maxX, room.width), maxY: Math.max(b.maxY, room.height) } : roomB;
  }, [objects, room]);

  // Tables holding the focused seats, padded so the neighbourhood stays visible.
  const focusBounds = useMemo(() => {
    if (!focus?.size) return null;
    const tables = objects.filter((o) => o.kind === "table" && o.seats.some((s) => focus.has(s.id)));
    const b = unionBounds(tables);
    if (!b) return null;
    const pad = 250;
    return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
  }, [focus, objects]);
  const initial = focusBounds ?? bounds;

  const userMoved = useRef(false);
  useEffect(() => {
    userMoved.current = false;
    fit(initial, 16);
    const el = ref.current;
    if (!el) return;
    // Refit on resize until the guest pans or zooms themselves.
    const ro = new ResizeObserver(() => {
      if (!userMoved.current) fit(initial, 16);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [initial, fit]);

  const drag = useRef<{ x: number; y: number; id: number } | null>(null);

  return (
    <div className={cn("relative overflow-hidden rounded-lg border border-line bg-[#f4f0ea]", className)}>
      <div
        ref={ref}
        className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          if (e.pointerType === "touch" && !e.isPrimary) return;
          drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          userMoved.current = true;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current || drag.current.id !== e.pointerId || isPinching()) return;
          panBy(e.clientX - drag.current.x, e.clientY - drag.current.y);
          drag.current = { ...drag.current, x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <svg className="size-full select-none" role="img" aria-label="Načrt prostora s sedežnim redom">
          <g transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}>
            <StaticPlan room={room} objects={objects} opts={{ occupants, highlight, showSeatNumbers: true }} />
          </g>
        </svg>
      </div>
      <div className="pointer-events-none absolute left-3 top-3 rounded-sm bg-surface/80 px-2 py-1 text-[11px] text-ink-3 backdrop-blur-sm max-sm:hidden">Ctrl + kolešček za povečavo</div>
      <div className="absolute bottom-3 right-3 flex flex-col gap-1 rounded-md border border-line bg-surface p-1 shadow-sm">
        {focusBounds && (
          <Button variant="ghost" size="icon-xs" onClick={() => fit(focusBounds, 16)} aria-label="Prikaži moj sedež" title="Prikaži moj sedež">
            <LocateFixed />
          </Button>
        )}
        <Button variant="ghost" size="icon-xs" onClick={() => { userMoved.current = true; zoomAt(1.25); }} aria-label="Povečaj">
          <Plus />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={() => { userMoved.current = true; zoomAt(0.8); }} aria-label="Pomanjšaj">
          <Minus />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={() => { userMoved.current = true; fit(bounds, 16); }} aria-label="Prikaži celoten načrt" title="Prikaži celoten načrt">
          <Maximize2 />
        </Button>
      </div>
    </div>
  );
}
