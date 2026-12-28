"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PlanDoc, SeatableGuest } from "@/lib/seating/types";

export type SaveState = "saved" | "pending" | "saving" | "error" | "offline" | "conflict";
export type Dropped = { attendeeId: string; reason: string };

const HISTORY_LIMIT = 200;
const SAVE_DELAY = 700;

/**
 * Editor document store.
 *  - `commit` records an undoable step; `preview` shows a transient state (e.g. while dragging)
 *    that becomes a single step when committed, or disappears with `cancelPreview`.
 *  - Every committed change is saved to the server automatically. Saves carry the revision they
 *    are based on; if someone else saved in the meantime the server answers 409 and the editor
 *    asks what to do instead of overwriting.
 */
export function usePlanStore(eventId: string, initial: { doc: PlanDoc; revision: number }, onDropped?: (d: Dropped[]) => void) {
  const [doc, setDoc] = useState(initial.doc);
  const docRef = useRef(initial.doc);
  const past = useRef<PlanDoc[]>([]);
  const future = useRef<PlanDoc[]>([]);
  const previewBase = useRef<PlanDoc | null>(null);
  const [historyTick, setHistoryTick] = useState(0);

  const [saveState, setSaveStateRaw] = useState<SaveState>("saved");
  const saveStateRef = useRef<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const revision = useRef(initial.revision);
  const savedDoc = useRef(initial.doc);
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryDelay = useRef(2000);
  const droppedCb = useRef(onDropped);
  useEffect(() => {
    droppedCb.current = onDropped;
  });

  const setSaveState = (s: SaveState) => {
    saveStateRef.current = s;
    setSaveStateRaw(s);
  };

  const apply = (next: PlanDoc) => {
    docRef.current = next;
    setDoc(next);
  };

  const flush = useCallback(async (opts: { keepalive?: boolean } = {}) => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (saveStateRef.current === "conflict") return;
    if (inFlight.current) return;
    if (previewBase.current) {
      // Never persist a half-finished drag; try again shortly.
      timer.current = setTimeout(() => flush(), 300);
      return;
    }
    const sending = docRef.current;
    if (sending === savedDoc.current) {
      setSaveState("saved");
      return;
    }
    inFlight.current = true;
    setSaveState("saving");
    const body = JSON.stringify({ revision: revision.current, doc: sending });
    try {
      const res = await fetch(`/api/events/${eventId}/seating`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body,
        keepalive: opts.keepalive && body.length < 60_000,
      });
      if (res.status === 409) {
        setSaveState("conflict");
        return;
      }
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setSaveError(json?.error ?? "Shranjevanje ni uspelo.");
        setSaveState("error");
        if (res.status >= 500) {
          timer.current = setTimeout(() => flush(), retryDelay.current);
          retryDelay.current = Math.min(retryDelay.current * 2, 30_000);
        }
        return;
      }
      retryDelay.current = 2000;
      revision.current = json.revision;
      savedDoc.current = sending;
      setSaveError(null);
      setLastSavedAt(Date.now());
      if (json.dropped?.length) droppedCb.current?.(json.dropped);
      if (docRef.current !== sending) {
        setSaveState("pending");
        timer.current = setTimeout(() => flush(), SAVE_DELAY);
      } else setSaveState("saved");
    } catch {
      setSaveState("offline");
      timer.current = setTimeout(() => flush(), retryDelay.current);
      retryDelay.current = Math.min(retryDelay.current * 2, 30_000);
    } finally {
      inFlight.current = false;
    }
  }, [eventId]);

  const schedule = useCallback(() => {
    if (saveStateRef.current === "conflict") return;
    if (saveStateRef.current !== "saving") setSaveState("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(), SAVE_DELAY);
  }, [flush]);

  const lastCoalesce = useRef<{ key: string; at: number } | null>(null);

  /** Records an undoable step. Steps with the same `coalesce` key in quick succession merge into one. */
  const commit = useCallback(
    (next: PlanDoc | ((d: PlanDoc) => PlanDoc), opts: { coalesce?: string } = {}) => {
      const value = typeof next === "function" ? next(docRef.current) : next;
      const base = previewBase.current ?? docRef.current;
      previewBase.current = null;
      if (value === base) {
        if (value !== docRef.current) apply(value);
        return;
      }
      const now = Date.now();
      const merge = opts.coalesce && lastCoalesce.current?.key === opts.coalesce && now - lastCoalesce.current.at < 900 && past.current.length > 0;
      lastCoalesce.current = opts.coalesce ? { key: opts.coalesce, at: now } : null;
      if (!merge) {
        past.current.push(base);
        if (past.current.length > HISTORY_LIMIT) past.current.shift();
      }
      future.current = [];
      apply(value);
      setHistoryTick((t) => t + 1);
      schedule();
    },
    [schedule],
  );

  const preview = useCallback((next: PlanDoc | ((d: PlanDoc) => PlanDoc)) => {
    const value = typeof next === "function" ? next(docRef.current) : next;
    if (!previewBase.current) previewBase.current = docRef.current;
    apply(value);
  }, []);

  const cancelPreview = useCallback(() => {
    if (previewBase.current) {
      apply(previewBase.current);
      previewBase.current = null;
    }
  }, []);

  const undo = useCallback(() => {
    if (previewBase.current) return;
    lastCoalesce.current = null;
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(docRef.current);
    apply(prev);
    setHistoryTick((t) => t + 1);
    schedule();
  }, [schedule]);

  const redo = useCallback(() => {
    if (previewBase.current) return;
    const next = future.current.pop();
    if (!next) return;
    past.current.push(docRef.current);
    apply(next);
    setHistoryTick((t) => t + 1);
    schedule();
  }, [schedule]);

  /** Replaces the document without an undo step (used for corrections the user is told about). */
  const amend = useCallback(
    (fn: (d: PlanDoc) => PlanDoc) => {
      const value = fn(docRef.current);
      if (value === docRef.current) return;
      apply(value);
      schedule();
    },
    [schedule],
  );

  const load = useCallback((next: PlanDoc, rev: number) => {
    if (timer.current) clearTimeout(timer.current);
    previewBase.current = null;
    past.current = [];
    future.current = [];
    revision.current = rev;
    savedDoc.current = next;
    apply(next);
    setHistoryTick((t) => t + 1);
    setSaveError(null);
    setSaveState("saved");
  }, []);

  const fetchLatest = useCallback(async () => {
    const res = await fetch(`/api/events/${eventId}/seating`, { cache: "no-store" });
    if (!res.ok) throw new Error("load");
    return (await res.json()) as { doc: PlanDoc; revision: number; guests: SeatableGuest[] };
  }, [eventId]);

  /** Conflict resolution: discard local changes and load the server version. */
  const reloadFromServer = useCallback(async () => {
    const latest = await fetchLatest();
    load(latest.doc, latest.revision);
    return latest;
  }, [fetchLatest, load]);

  /** Conflict resolution: keep the local version and save it over the server version. */
  const overwriteServer = useCallback(async () => {
    const latest = await fetchLatest();
    revision.current = latest.revision;
    setSaveState("pending");
    await flush();
  }, [fetchLatest, flush]);

  /** Adopts a newer server version (saved from another window) when there are no local edits. */
  const adoptIfIdle = useCallback(
    (next: PlanDoc, rev: number) => {
      if (rev <= revision.current) return false;
      if (saveStateRef.current !== "saved" || inFlight.current || previewBase.current) return false;
      load(next, rev);
      return true;
    },
    [load],
  );

  // Warn before leaving with unsaved changes and try to push them out when the page is hidden.
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (saveStateRef.current !== "saved" && docRef.current !== savedDoc.current) {
        e.preventDefault();
      }
    };
    const hide = () => {
      if (document.visibilityState === "hidden" && docRef.current !== savedDoc.current) flush({ keepalive: true });
    };
    const online = () => {
      if (saveStateRef.current === "offline") flush();
    };
    window.addEventListener("beforeunload", before);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("online", online);
    };
  }, [flush]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return {
    doc,
    docRef,
    commit,
    preview,
    cancelPreview,
    isPreviewing: () => previewBase.current !== null,
    undo,
    redo,
    amend,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    historyTick,
    saveState,
    saveError,
    lastSavedAt,
    flush,
    reloadFromServer,
    overwriteServer,
    adoptIfIdle,
    revision: () => revision.current,
  };
}

export type PlanStore = ReturnType<typeof usePlanStore>;
