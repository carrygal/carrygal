"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type View = { tx: number; ty: number; scale: number };
export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export const MIN_SCALE = 0.05;
export const MAX_SCALE = 4;

/**
 * Viewport state for an SVG canvas: screen = world * scale + translate.
 * Handles wheel / trackpad (ctrl+wheel = pinch zoom) and two-finger touch pinch.
 */
/**
 * wheel: "pan"         – plain wheel pans, ctrl/⌘+wheel (and trackpad pinch) zooms (editor)
 *        "passthrough" – only ctrl/⌘+wheel zooms; plain wheel scrolls the page (embedded viewer)
 */
export function usePanZoom(containerRef: React.RefObject<HTMLElement | null>, opts: { wheel?: "pan" | "passthrough" } = {}) {
  const [view, setView] = useState<View>({ tx: 0, ty: 0, scale: 0.4 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const wheelMode = opts.wheel ?? "pan";

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const el = containerRef.current;
      const rect = el?.getBoundingClientRect() ?? { left: 0, top: 0 };
      const v = viewRef.current;
      return { x: (clientX - rect.left - v.tx) / v.scale, y: (clientY - rect.top - v.ty) / v.scale };
    },
    [containerRef],
  );

  const zoomAt = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const px = (clientX ?? rect.left + rect.width / 2) - rect.left;
      const py = (clientY ?? rect.top + rect.height / 2) - rect.top;
      setView((v) => {
        const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor));
        const k = scale / v.scale;
        return { scale, tx: px - (px - v.tx) * k, ty: py - (py - v.ty) * k };
      });
    },
    [containerRef],
  );

  const panBy = useCallback((dx: number, dy: number) => setView((v) => ({ ...v, tx: v.tx + dx, ty: v.ty + dy })), []);

  const fit = useCallback(
    (b: Bounds, padding = 40) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const w = Math.max(1, b.maxX - b.minX);
      const h = Math.max(1, b.maxY - b.minY);
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min((rect.width - padding * 2) / w, (rect.height - padding * 2) / h)));
      setView({ scale, tx: (rect.width - w * scale) / 2 - b.minX * scale, ty: (rect.height - h * scale) / 2 - b.minY * scale });
    },
    [containerRef],
  );

  // Wheel / trackpad
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (wheelMode === "passthrough" && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
      } else {
        panBy(-e.deltaX, -e.deltaY);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [containerRef, zoomAt, panBy, wheelMode]);

  // Touch pinch (two pointers) – tracked on the container in the capture phase.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; cx: number; cy: number } | null>(null);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      }
    };
    const move = (e: PointerEvent) => {
      if (!pointers.current.has(e.pointerId)) return;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.current.size === 2 && pinch.current) {
        const [a, b] = [...pointers.current.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        panBy(cx - pinch.current.cx, cy - pinch.current.cy);
        if (pinch.current.dist > 0) zoomAt(dist / pinch.current.dist, cx, cy);
        pinch.current = { dist, cx, cy };
      }
    };
    const up = (e: PointerEvent) => {
      pointers.current.delete(e.pointerId);
      if (pointers.current.size < 2) pinch.current = null;
    };
    el.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, [containerRef, panBy, zoomAt]);

  const isPinching = useCallback(() => pointers.current.size >= 2, []);

  return { view, setView, screenToWorld, zoomAt, panBy, fit, isPinching };
}
