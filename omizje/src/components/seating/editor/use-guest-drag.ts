"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type DragPayload = { attendeeIds: string[]; label: string; fromSeat: string | null };
export type DropTarget = { kind: "seat"; seatId: string } | { kind: "table"; tableId: string } | { kind: "panel" } | null;

/**
 * Pointer-based drag & drop for guests (works with mouse, pen and touch, and over SVG).
 * Hit-testing uses the DOM: seats carry data-seat-id, tables data-object-id and the
 * guest list data-guest-panel.
 */
export function useGuestDrag(opts: {
  isTable: (id: string) => boolean;
  onDrop: (payload: DragPayload, target: DropTarget) => void;
  edgePan?: (dx: number, dy: number) => void;
  canvasRect?: () => DOMRect | null;
}) {
  const [drag, setDrag] = useState<{ payload: DragPayload; x: number; y: number; target: DropTarget } | null>(null);
  const ref = useRef(drag);
  ref.current = drag;
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const raf = useRef<number | null>(null);

  const hitTest = useCallback((x: number, y: number): DropTarget => {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const seat = el.closest("[data-seat-id]");
    if (seat) return { kind: "seat", seatId: seat.getAttribute("data-seat-id")! };
    const obj = el.closest("[data-object-id]");
    if (obj) {
      const id = obj.getAttribute("data-object-id")!;
      if (optsRef.current.isTable(id)) return { kind: "table", tableId: id };
    }
    if (el.closest("[data-guest-panel]")) return { kind: "panel" };
    return null;
  }, []);

  const start = useCallback(
    (payload: DragPayload, x: number, y: number) => {
      pointer.current = { x, y };
      setDrag({ payload, x, y, target: hitTest(x, y) });
    },
    [hitTest],
  );

  const cancel = useCallback(() => setDrag(null), []);

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
      const target = hitTest(e.clientX, e.clientY);
      setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY, target } : d));
    };
    const up = (e: PointerEvent) => {
      const d = ref.current;
      setDrag(null);
      if (d) optsRef.current.onDrop(d.payload, hitTest(e.clientX, e.clientY));
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setDrag(null);
      }
    };
    // Pan the canvas when the pointer rests near its edge — but only once the pointer has been
    // well inside the canvas, so that dragging in from the guest list does not shift the view.
    let entered = false;
    let edgeSince = 0;
    const tick = () => {
      const p = pointer.current;
      const rect = optsRef.current.canvasRect?.();
      const m = 36;
      if (p && rect && optsRef.current.edgePan) {
        const inside = p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom;
        if (p.x > rect.left + m * 2 && p.x < rect.right - m * 2 && p.y > rect.top + m * 2 && p.y < rect.bottom - m * 2) entered = true;
        const dx = p.x < rect.left + m ? 10 : p.x > rect.right - m ? -10 : 0;
        const dy = p.y < rect.top + m ? 10 : p.y > rect.bottom - m ? -10 : 0;
        if (inside && entered && (dx || dy)) {
          if (!edgeSince) edgeSince = performance.now();
          else if (performance.now() - edgeSince > 350) optsRef.current.edgePan(dx, dy);
        } else edgeSince = 0;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    document.body.style.cursor = "grabbing";
    document.body.style.userSelect = "none";
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      if (raf.current) cancelAnimationFrame(raf.current);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    // Only (re)bind when a drag starts or ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drag, hitTest, cancel]);

  return { drag, start, cancel };
}
