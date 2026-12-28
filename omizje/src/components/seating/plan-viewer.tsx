"use client";

import { useEffect, useMemo, useRef } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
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
  className,
}: {
  room: Room;
  objects: PlanObject[];
  occupants: Record<string, Occupant | undefined>;
  highlight?: Set<string>;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { view, zoomAt, fit, panBy, isPinching } = usePanZoom(ref, { wheel: "passthrough" });
  const bounds = useMemo(() => {
    const b = unionBounds(objects);
    const roomB = { minX: 0, minY: 0, maxX: room.width, maxY: room.height };
    return b ? { minX: Math.min(b.minX, 0), minY: Math.min(b.minY, 0), maxX: Math.max(b.maxX, room.width), maxY: Math.max(b.maxY, room.height) } : roomB;
  }, [objects, room]);

  useEffect(() => {
    fit(bounds, 16);
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => fit(bounds, 16));
    ro.observe(el);
    return () => ro.disconnect();
  }, [bounds, fit]);

  const drag = useRef<{ x: number; y: number; id: number } | null>(null);

  return (
    <div className={cn("relative overflow-hidden rounded-lg border border-line bg-[#f4f0ea]", className)}>
      <div
        ref={ref}
        className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          if (e.pointerType === "touch" && !e.isPrimary) return;
          drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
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
        <Button variant="ghost" size="icon-xs" onClick={() => zoomAt(1.25)} aria-label="Povečaj">
          <Plus />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={() => zoomAt(0.8)} aria-label="Pomanjšaj">
          <Minus />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={() => fit(bounds, 16)} aria-label="Prikaži celoten načrt">
          <Maximize2 />
        </Button>
      </div>
    </div>
  );
}
