"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  Armchair,
  Check,
  ChevronDown,
  CircleAlert,
  CloudCheck,
  CloudOff,
  Copy,
  Download,
  Eye,
  FileDown,
  Hand,
  Keyboard,
  LayoutGrid,
  Lock,
  Maximize,
  Maximize2,
  Minimize,
  Minus,
  MousePointer2,
  PanelLeft,
  PanelRight,
  Plus,
  Printer,
  Redo2,
  RotateCw,
  Shapes,
  Sparkles,
  Trash2,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { ELEMENT_DEFAULTS, TABLE_DEFAULTS, computeSeatPlacements, objectBounds, tableDisplayName, unionBounds } from "@/lib/seating/geometry";
import {
  addObjects,
  assignGroup,
  assignSeat,
  cloneObjects,
  createElement,
  createTable,
  deleteObjects,
  duplicateObjects,
  findConflicts,
  freeSpot,
  moveObjects,
  planStats,
  pruneAssignments,
  seatIndex,
  seatOfAttendee,
  seatWorldPosition,
  unassign,
  unassignAttendee,
  updateObject,
  updateSeat,
} from "@/lib/seating/ops";
import { suggestSeating, type Suggestion } from "@/lib/seating/suggest";
import type { ElementShape, PlanDoc, PlanObject, SeatableGuest, TableShape } from "@/lib/seating/types";
import { ELEMENT_SHAPES, TABLE_SHAPES, isWallMounted } from "@/lib/seating/types";
import { groupColor } from "@/lib/constants";
import { countLabel, PEOPLE, plural } from "@/lib/format";
import { setSeatingVisibilityAction } from "@/server/actions/events";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuCheckboxItem, Popover, PopoverContent, PopoverTrigger, Tooltip } from "@/components/ui/menu";
import { Spinner } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Occupant } from "../plan-render";
import { usePanZoom } from "../use-pan-zoom";
import { EditorCanvas, isTyping } from "./canvas";
import { BulkTablesDialog, ConflictDialog, ShortcutsDialog, SuggestDialog } from "./dialogs";
import { GuestPanel, type SeatInfo } from "./guest-panel";
import { Inspector, ShapeIcon } from "./inspector";
import { RulesPanel } from "./rules-panel";
import { SeatPopover } from "./seat-popover";
import { useGuestDrag, type DragPayload, type DropTarget } from "./use-guest-drag";
import { usePlanStore, type Dropped } from "./use-plan-store";

type Visibility = "hidden" | "own" | "full";

export interface SeatingEditorProps {
  eventId: string;
  initialDoc: PlanDoc;
  initialRevision: number;
  guests: SeatableGuest[];
  pendingInvitations: number;
  visibility: Visibility;
  staleNames: string[];
}

const ELEMENT_GROUPS: { label: string; items: ElementShape[] }[] = [
  { label: "Prostor", items: ["entrance", "door", "window", "wall", "pillar"] },
  { label: "Postrežba", items: ["buffet", "bar", "kitchen", "cake", "gifts"] },
  { label: "Zabava", items: ["dancefloor", "stage", "dj"] },
  { label: "Drugo", items: ["plant", "custom"] },
];

function useMedia(query: string) {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatch(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return match;
}

function useFillHeight(ref: React.RefObject<HTMLElement | null>, disabled: boolean) {
  const [h, setH] = useState<number | null>(null);
  useEffect(() => {
    if (disabled) return;
    const calc = () => {
      const el = ref.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setH(Math.max(520, window.innerHeight - top));
    };
    calc();
    window.addEventListener("resize", calc);
    const t = setTimeout(calc, 200);
    return () => {
      window.removeEventListener("resize", calc);
      clearTimeout(t);
    };
  }, [ref, disabled]);
  return h;
}

function usePersistentFlag(key: string, initial: boolean) {
  const [v, setV] = useState(initial);
  useEffect(() => {
    const s = window.localStorage.getItem(key);
    if (s === "1" || s === "0") setV(s === "1");
  }, [key]);
  return [
    v,
    (n: boolean) => {
      setV(n);
      try {
        window.localStorage.setItem(key, n ? "1" : "0");
      } catch {}
    },
  ] as const;
}

export function SeatingEditor(props: SeatingEditorProps) {
  const { eventId, guests } = props;
  const guestsById = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests]);
  const nameOf = useCallback((id: string) => guestsById.get(id)?.name ?? "Gost", [guestsById]);

  const onDropped = useCallback(
    (d: Dropped[]) => {
      const ids = new Set(d.map((x) => x.attendeeId));
      store.amend((doc) => ({ ...doc, assignments: Object.fromEntries(Object.entries(doc.assignments).filter(([, a]) => !ids.has(a))) }));
      toast.warning(`${countLabel(ids.size, ["oseba je bila odstranjena", "osebi sta bili odstranjeni", "osebe so bile odstranjene", "oseb je bilo odstranjenih"])} s sedeža, ker ne ${plural(ids.size, ["prihaja", "prihajata", "prihajajo", "prihajajo"])} več.`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const store = usePlanStore(eventId, { doc: props.initialDoc, revision: props.initialRevision }, onDropped);
  const { doc, commit } = store;

  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [tool, setTool] = useState<"select" | "hand">("select");
  const [leftTab, setLeftTab] = useState<"guests" | "rules">("guests");
  const [showNames, setShowNames] = usePersistentFlag("omizje.seating.names", true);
  const [showNumbers, setShowNumbers] = usePersistentFlag("omizje.seating.numbers", true);
  const [byGroup, setByGroup] = usePersistentFlag("omizje.seating.groupColors", false);
  const [showLegend, setShowLegend] = usePersistentFlag("omizje.seating.legend", true);
  const [seatPop, setSeatPop] = useState<{ seatId: string; x: number; y: number } | null>(null);
  const [armed, setArmed] = useState<{ ids: string[]; label: string } | null>(null);
  const [query, setQuery] = useState("");
  const [focusSeat, setFocusSeat] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [guestSheet, setGuestSheet] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(false);
  const [conflictBusy, setConflictBusy] = useState(false);
  const [mobileHint, setMobileHint] = useState(true);
  const clipboard = useRef<PlanObject[]>([]);
  const labelRef = useRef<HTMLInputElement>(null);

  const mobile = useMedia("(max-width: 767px)");
  const wide = useMedia("(min-width: 1180px)");
  const layoutLocked = mobile;

  const rootRef = useRef<HTMLDivElement>(null);
  const fillH = useFillHeight(rootRef, fullscreen);
  const canvasRef = useRef<HTMLDivElement>(null);
  const pz = usePanZoom(canvasRef, { wheel: "pan" });

  /* ───────────── derived ───────────── */

  const idx = useMemo(() => seatIndex(doc), [doc]);
  const bySeat = useMemo(() => seatOfAttendee(doc), [doc]);
  const seatInfo = useMemo(() => {
    const m = new Map<string, SeatInfo>();
    const numCache = new Map<string, Map<string, number>>();
    for (const [aid, sid] of bySeat) {
      const hit = idx.get(sid);
      if (!hit) continue;
      let nums = numCache.get(hit.obj.id);
      if (!nums) {
        nums = new Map(computeSeatPlacements(hit.obj.shape as TableShape, hit.obj.w, hit.obj.h, hit.obj.seatConfig ?? {}).map((p) => [`${p.side}:${p.index}`, p.number]));
        numCache.set(hit.obj.id, nums);
      }
      m.set(aid, { seatId: sid, tableName: tableDisplayName(hit.obj), number: nums.get(`${hit.seat.side}:${hit.seat.index}`) ?? 0, locked: hit.seat.locked });
    }
    return m;
  }, [bySeat, idx]);

  const occupants = useMemo(() => {
    const out: Record<string, Occupant | undefined> = {};
    const paint = (g: SeatableGuest | undefined) => (byGroup && g?.groupColor ? groupColor(g.groupColor).soft : undefined);
    for (const [sid, aid] of Object.entries(doc.assignments)) {
      const g = guestsById.get(aid);
      if (!g) continue;
      out[sid] = { name: g.name, color: paint(g) ?? (g.status === "maybe" ? "#f6eedb" : undefined), tentative: g.status === "maybe" };
    }
    if (suggestion) {
      for (const [sid, aid] of Object.entries(suggestion.assignments)) {
        const g = guestsById.get(aid);
        if (g && !out[sid]) out[sid] = { name: g.name, ghost: true };
      }
    }
    return out;
  }, [doc.assignments, guestsById, suggestion, byGroup]);

  const conflicts = useMemo(() => findConflicts(doc, guests), [doc, guests]);
  const conflictSeats = useMemo(() => new Set(conflicts.flatMap((c) => c.seatIds)), [conflicts]);
  const stats = useMemo(() => planStats(doc, guests), [doc, guests]);
  const highlight = useMemo(() => {
    const s = new Set<string>();
    const q = query.trim().toLocaleLowerCase("sl");
    if (q.length >= 2) for (const g of guests) if (g.name.toLocaleLowerCase("sl").includes(q) && bySeat.has(g.id)) s.add(bySeat.get(g.id)!);
    if (focusSeat) s.add(focusSeat);
    if (seatPop) s.add(seatPop.seatId);
    return s;
  }, [query, guests, bySeat, focusSeat, seatPop]);

  const isTableId = useCallback((id: string) => store.docRef.current.objects.some((o) => o.id === id && o.kind === "table"), [store.docRef]);

  /* ───────────── view helpers ───────────── */

  const fitAll = useCallback(() => {
    const d = store.docRef.current;
    const b = unionBounds(d.objects);
    const room = { minX: 0, minY: 0, maxX: d.room.width, maxY: d.room.height };
    pz.fit(b ? { minX: Math.min(b.minX, 0), minY: Math.min(b.minY, 0), maxX: Math.max(b.maxX, room.maxX), maxY: Math.max(b.maxY, room.maxY) } : room, 48);
  }, [pz, store.docRef]);

  const fitted = useRef(false);
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (!fitted.current && el.clientWidth > 0) {
        fitted.current = true;
        fitAll();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitAll]);
  useEffect(() => {
    const t = setTimeout(fitAll, 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen]);

  const centerOn = useCallback(
    (x: number, y: number, minScale = 0.55) => {
      const el = canvasRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      pz.setView((v) => {
        const scale = Math.max(v.scale, minScale);
        return { scale, tx: r.width / 2 - x * scale, ty: r.height / 2 - y * scale };
      });
    },
    [pz],
  );

  const viewCenter = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return { x: doc.room.width / 2, y: doc.room.height / 2 };
    const r = el.getBoundingClientRect();
    const p = pz.screenToWorld(r.left + r.width / 2, r.top + r.height / 2);
    return { x: Math.round(Math.min(Math.max(p.x, 100), doc.room.width - 100)), y: Math.round(Math.min(Math.max(p.y, 100), doc.room.height - 100)) };
  }, [pz, doc.room]);

  /* ───────────── external changes ───────────── */

  // A newer version saved from another window: adopt it if nothing is pending here.
  useEffect(() => {
    if (store.adoptIfIdle(props.initialDoc, props.initialRevision)) {
      setSuggestion(null);
      toast.info("Sedežni red je bil posodobljen v drugem oknu.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.initialRevision]);

  // Guests who stopped attending lose their seat; tell the organizer who.
  const prevGuests = useRef(guests);
  useEffect(() => {
    const r = pruneAssignments(store.docRef.current, guests);
    if (r.removed.length) {
      const prev = new Map(prevGuests.current.map((g) => [g.id, g.name]));
      const names = r.removed.map((id) => prev.get(id)).filter(Boolean) as string[];
      store.amend(() => r.doc);
      toast.warning(
        names.length
          ? `${names.join(", ")} ${notComing(names.length)}.`
          : `Sedeži oseb, ki ne prihajajo več, so sproščeni (${r.removed.length}).`,
      );
    }
    prevGuests.current = guests;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guests]);
  useEffect(() => {
    if (props.staleNames.length)
      toast.warning(`${props.staleNames.join(", ")} ${notComing(props.staleNames.length)}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the selection valid after undo/redo or remote updates.
  useEffect(() => {
    setSelection((s) => {
      if (!s.size) return s;
      const ids = new Set(doc.objects.map((o) => o.id));
      const next = new Set([...s].filter((id) => ids.has(id)));
      return next.size === s.size ? s : next;
    });
    if (seatPop && !idx.has(seatPop.seatId)) setSeatPop(null);
  }, [doc, idx, seatPop]);

  useEffect(() => {
    if (!focusSeat) return;
    const t = setTimeout(() => setFocusSeat(null), 2600);
    return () => clearTimeout(t);
  }, [focusSeat]);

  /* ───────────── actions ───────────── */

  const addTable = (shape: TableShape) => {
    const c = viewCenter();
    const t = createTable(doc, shape, c.x, c.y);
    const spot = freeSpot(doc, t, c.x, c.y, doc.room.gridSize);
    commit(addObjects(doc, [{ ...t, ...spot }]));
    setSelection(new Set([t.id]));
  };
  const addElement = (shape: ElementShape) => {
    const c = viewCenter();
    const el = createElement(doc, shape, c.x, c.y);
    let placed: PlanObject;
    if (isWallMounted(shape)) {
      // Doors, windows and the entrance start on the wall nearest to the view centre.
      const { width, height } = doc.room;
      const d = [
        { d: c.y, x: c.x, y: -6, rotation: 0 },
        { d: width - c.x, x: width + 6, y: c.y, rotation: 90 },
        { d: height - c.y, x: c.x, y: height + 6, rotation: 180 },
        { d: c.x, x: -6, y: c.y, rotation: 270 },
      ].sort((a, b) => a.d - b.d)[0];
      placed = { ...el, x: d.x, y: d.y, rotation: d.rotation };
    } else placed = { ...el, ...freeSpot(doc, el, c.x, c.y, doc.room.gridSize) };
    commit(addObjects(doc, [placed]));
    setSelection(new Set([el.id]));
  };

  const deleteSelection = useCallback(() => {
    const d = store.docRef.current;
    const objs = d.objects.filter((o) => selection.has(o.id));
    if (!objs.length) return;
    const locked = objs.filter((o) => o.locked);
    const removable = objs.filter((o) => !o.locked);
    if (!removable.length) {
      toast.error("Zaklenjenih elementov ni mogoče izbrisati. Najprej jih odklenite.");
      return;
    }
    const seated = removable.flatMap((o) => o.seats).filter((s) => d.assignments[s.id]).length;
    commit(deleteObjects(d, new Set(removable.map((o) => o.id))));
    setSelection(new Set(locked.map((o) => o.id)));
    toast(removable.length === 1 ? `Izbrisano: ${removable[0].kind === "table" ? tableDisplayName(removable[0]) : removable[0].label || "element"}` : `Izbrisanih elementov: ${removable.length}`, {
      description: seated ? `${countLabel(seated, ["oseba je ostala", "osebi sta ostali", "osebe so ostale", "oseb je ostalo"])} brez sedeža.` : locked.length ? "Zaklenjeni elementi so ostali." : undefined,
      action: { label: "Razveljavi", onClick: () => store.undo() },
    });
  }, [selection, commit, store]);

  const duplicateSelection = useCallback(() => {
    const d = store.docRef.current;
    if (!selection.size) return;
    const r = duplicateObjects(d, selection, Math.max(d.room.gridSize, 50));
    commit(r.doc);
    setSelection(new Set(r.ids));
  }, [selection, commit, store.docRef]);

  const releasedToast = useCallback((ids: string[]) => {
    if (!ids.length) return;
    toast.warning(`${ids.map(nameOf).join(", ")} ${plural(ids.length, ["nima več sedeža, ker je bil sedež odstranjen", "nimata več sedeža, ker sta bila sedeža odstranjena", "nimajo več sedeža, ker so bili sedeži odstranjeni", "nimajo več sedeža, ker so bili sedeži odstranjeni"])}.`, {
      action: { label: "Razveljavi", onClick: () => store.undo() },
    });
  }, [nameOf, store]);

  const doAssign = useCallback(
    (attendeeId: string, seatId: string) => {
      const r = assignSeat(store.docRef.current, attendeeId, seatId);
      if (r.error) return toast.error(r.error);
      commit(r.doc);
      if (r.displaced) toast(`${nameOf(r.displaced)} je zdaj brez sedeža.`, { action: { label: "Razveljavi", onClick: () => store.undo() } });
      if (r.swappedWith) toast(`${nameOf(attendeeId)} in ${nameOf(r.swappedWith)} sta zamenjala sedeža.`);
    },
    [commit, nameOf, store],
  );

  const doAssignMany = useCallback(
    (ids: string[], seatId: string) => {
      if (ids.length === 1) return doAssign(ids[0], seatId);
      const r = assignGroup(store.docRef.current, ids, seatId);
      if (!r.placed && r.error) return toast.error(r.error);
      commit(r.doc);
      if (r.error) toast.warning(r.error);
    },
    [doAssign, commit, store.docRef],
  );

  const firstFreeSeat = useCallback(
    (tableId: string) => {
      const t = store.docRef.current.objects.find((o) => o.id === tableId);
      return t?.seats.find((s) => s.status !== "unavailable" && !store.docRef.current.assignments[s.id])?.id ?? null;
    },
    [store.docRef],
  );

  const onDrop = useCallback(
    (p: DragPayload, target: DropTarget) => {
      if (!target) return;
      if (target.kind === "panel") {
        if (p.fromSeat) {
          const r = unassignAttendee(store.docRef.current, p.attendeeIds[0]);
          if (r.error) toast.error(r.error);
          else commit(r.doc);
        }
        return;
      }
      if (target.kind === "seat") return doAssignMany(p.attendeeIds, target.seatId);
      const free = firstFreeSeat(target.tableId);
      if (!free) return toast.error("Za to mizo ni prostih sedežev.");
      doAssignMany(p.attendeeIds, free);
    },
    [doAssignMany, firstFreeSeat, commit, store.docRef],
  );

  const gd = useGuestDrag({
    isTable: isTableId,
    onDrop,
    edgePan: (dx, dy) => pz.panBy(dx, dy),
    canvasRect: () => canvasRef.current?.getBoundingClientRect() ?? null,
  });
  const dropSeat = gd.drag?.target?.kind === "seat" ? gd.drag.target.seatId : gd.drag?.target?.kind === "table" ? firstFreeSeat(gd.drag.target.tableId) : null;

  const locate = useCallback(
    (attendeeId: string) => {
      const sid = seatOfAttendee(store.docRef.current).get(attendeeId);
      if (!sid) return;
      const p = seatWorldPosition(store.docRef.current, sid);
      if (p) centerOn(p.x, p.y);
      setFocusSeat(sid);
      const t = idx.get(sid)?.obj;
      if (t) setSelection(new Set([t.id]));
      if (mobile) setGuestSheet(false);
    },
    [centerOn, idx, mobile, store.docRef],
  );

  const focusObject = useCallback(
    (ids: Set<string>, focus?: boolean) => {
      setSelection(ids);
      if (focus && ids.size === 1) {
        const o = store.docRef.current.objects.find((x) => ids.has(x.id));
        if (o) centerOn(o.x, o.y, 0.45);
      }
    },
    [centerOn, store.docRef],
  );

  const onSeatTap = useCallback(
    (seatId: string, x: number, y: number) => {
      if (armed) {
        doAssignMany(armed.ids, seatId);
        setArmed(null);
        return;
      }
      setSeatPop({ seatId, x, y });
    },
    [armed, doAssignMany],
  );

  const onSeatGuestDrag = useCallback(
    (seatId: string, attendeeId: string, x: number, y: number) => {
      if (idx.get(seatId)?.seat.locked) {
        toast.error("Sedež je zaklenjen. Odklenite ga, če želite gosta premakniti.");
        return;
      }
      setSeatPop(null);
      gd.start({ attendeeIds: [attendeeId], label: nameOf(attendeeId), fromSeat: seatId }, x, y);
    },
    [idx, gd, nameOf],
  );

  const runSuggestion = (includeMaybe: boolean) => {
    const s = suggestSeating(store.docRef.current, guests, { includeMaybe });
    if (!s.placed) {
      toast.info(s.notes[0] ?? "Predloga ni bilo mogoče pripraviti.");
      return;
    }
    setSuggestion(s);
    setSelection(new Set());
    setSeatPop(null);
  };

  const acceptSuggestion = () => {
    if (!suggestion) return;
    const d = store.docRef.current;
    const seated = seatOfAttendee(d);
    const sidx = seatIndex(d);
    const assignments = { ...d.assignments };
    let n = 0;
    for (const [sid, aid] of Object.entries(suggestion.assignments)) {
      const hit = sidx.get(sid);
      if (!hit || hit.seat.locked || hit.seat.status !== "open" || assignments[sid] || seated.has(aid) || !guestsById.has(aid)) continue;
      assignments[sid] = aid;
      seated.set(aid, sid);
      n++;
    }
    setSuggestion(null);
    if (!n) return toast.info("Predlog ni več veljaven, ker se je razporeditev medtem spremenila.");
    commit({ ...d, assignments });
    toast.success(`Posedenih: ${countLabel(n, PEOPLE)}.`, { action: { label: "Razveljavi", onClick: () => store.undo() } });
  };

  const clearAssignments = () => {
    const d = store.docRef.current;
    const r = unassign(d, Object.keys(d.assignments), true);
    commit(r.doc);
    setClearOpen(false);
    toast(r.skipped ? `Razporeditve so odstranjene. Zaklenjeni sedeži (${r.skipped}) so ostali.` : "Vse razporeditve so odstranjene.", { action: { label: "Razveljavi", onClick: () => store.undo() } });
  };

  /* ───────────── keyboard ───────────── */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if ((e.target as Element | null)?.closest?.('[role="dialog"],[role="alertdialog"],[role="menu"]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const d = store.docRef.current;
      const k = e.key.toLowerCase();
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (mod && k === "y") {
        e.preventDefault();
        store.redo();
        return;
      }
      if (mod && k === "a") {
        if (layoutLocked) return;
        e.preventDefault();
        setSelection(new Set(d.objects.map((o) => o.id)));
        return;
      }
      if (mod && k === "d") {
        e.preventDefault();
        if (!layoutLocked) duplicateSelection();
        return;
      }
      if (mod && k === "c") {
        const objs = d.objects.filter((o) => selection.has(o.id));
        if (objs.length) clipboard.current = structuredClone(objs);
        return;
      }
      if (mod && k === "v") {
        if (layoutLocked || !clipboard.current.length) return;
        e.preventDefault();
        const r = cloneObjects(d, clipboard.current, Math.max(d.room.gridSize, 50));
        clipboard.current = clipboard.current.map((o) => ({ ...o, x: o.x + Math.max(d.room.gridSize, 50), y: o.y + Math.max(d.room.gridSize, 50) }));
        commit(r.doc);
        setSelection(new Set(r.ids));
        return;
      }
      if (mod) return;
      if (e.key === "Escape") {
        if (armed) setArmed(null);
        else if (seatPop) setSeatPop(null);
        else setSelection(new Set());
        return;
      }
      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        setShortcutsOpen(true);
        return;
      }
      if (k === "+" || k === "=") return pz.zoomAt(1.2);
      if (k === "-" || k === "_") return pz.zoomAt(1 / 1.2);
      if (k === "0") return fitAll();
      if (k === "h") return setTool("hand");
      if (k === "v") return setTool("select");
      if (layoutLocked || !selection.size) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelection();
        return;
      }
      if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? d.room.gridSize : 10;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        commit(moveObjects(d, selection, dx, dy), { coalesce: "nudge" });
        return;
      }
      if (k === "r") {
        let next = d;
        for (const id of selection) {
          const o = next.objects.find((x) => x.id === id);
          if (o && !o.locked) next = updateObject(next, id, { rotation: o.rotation + (e.shiftKey ? -15 : 15) }).doc;
        }
        commit(next, { coalesce: "rotate" });
        return;
      }
      if (k === "l") {
        const objs = d.objects.filter((o) => selection.has(o.id));
        const all = objs.every((o) => o.locked);
        commit({ ...d, objects: d.objects.map((o) => (selection.has(o.id) ? { ...o, locked: !all } : o)) });
        toast(all ? "Odklenjeno." : "Zaklenjeno: postavitve ni mogoče spreminjati, dokler ne odklenete.");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store, selection, armed, seatPop, layoutLocked, duplicateSelection, deleteSelection, commit, pz, fitAll]);

  /* ───────────── publish & export ───────────── */

  const [visPending, startVis] = useTransition();
  const [visibility, setVisibility] = useState<Visibility>(props.visibility);
  useEffect(() => setVisibility(props.visibility), [props.visibility]);
  const changeVisibility = (v: Visibility) =>
    startVis(async () => {
      await store.flush();
      const r = await setSeatingVisibilityAction(eventId, v);
      if (r?.ok) {
        setVisibility(v);
        if (r.message) toast.success(r.message);
      } else if (r) toast.error(r.error);
    });

  const openExport = async (href: string) => {
    const w = window.open("about:blank", "_blank");
    await store.flush();
    if (w) w.location.href = href;
    else window.location.href = href;
  };

  const download = async (href: string) => {
    await store.flush();
    window.location.href = href;
  };

  /* ───────────── layout ───────────── */

  const single = selection.size === 1 ? doc.objects.find((o) => selection.has(o.id)) : undefined;
  const showRight = wide || rightOpen;
  const showLeft = !mobile && (wide || leftOpen);
  const unseatedYes = guests.filter((g) => g.status === "yes" && !bySeat.has(g.id)).length;
  const unseatedMaybe = guests.filter((g) => g.status === "maybe" && !bySeat.has(g.id)).length;
  const freeSeats = doc.objects.flatMap((o) => o.seats).filter((s) => s.status === "open" && !s.locked && !doc.assignments[s.id]).length;

  const guestPanel = (
    <GuestPanel
      guests={guests}
      seatInfo={seatInfo}
      pendingInvitations={props.pendingInvitations}
      eventId={eventId}
      onDragStart={(p, x, y) => {
        setSeatPop(null);
        setArmed(null);
        gd.start(p, x, y);
      }}
      onLocate={locate}
      onUnassign={(id) => {
        const r = unassignAttendee(store.docRef.current, id);
        if (r.error) toast.error(r.error);
        else commit(r.doc);
      }}
      armed={armed?.ids ?? null}
      onArm={(ids, label) => {
        if (armed && armed.ids.join() === ids.join()) return setArmed(null);
        setArmed({ ids, label });
        setSeatPop(null);
        if (mobile) setGuestSheet(false);
      }}
      query={query}
      onQueryChange={setQuery}
      dropActive={!!gd.drag?.payload.fromSeat && gd.drag.target?.kind === "panel"}
      compact={mobile}
    />
  );

  return (
    <div
      ref={rootRef}
      className={cn("flex min-h-0 flex-col bg-canvas", fullscreen && "fixed inset-0 z-40")}
      style={fullscreen ? undefined : { height: fillH ?? undefined, minHeight: 520 }}
    >
      {/* ───────────── Toolbar ───────────── */}
      <div className="no-print @container/tb flex h-12 shrink-0 items-center gap-1 border-b border-line bg-surface px-2 sm:px-3">
        {!mobile && !wide && (
          <ToolButton label={leftOpen ? "Skrij seznam gostov" : "Prikaži seznam gostov"} onClick={() => setLeftOpen(!leftOpen)} active={leftOpen}>
            <PanelLeft />
          </ToolButton>
        )}
        {mobile && (
          <Button variant="secondary" size="sm" onClick={() => setGuestSheet(true)}>
            <Users /> Gostje
            {stats.unseated > 0 && <span className="rounded-sm bg-clay-100 px-1.5 text-[11px] font-semibold tabular text-clay-700">{stats.unseated}</span>}
          </Button>
        )}
        <ToolButton label="Razveljavi" shortcut="Ctrl Z" onClick={store.undo} disabled={!store.canUndo}>
          <Undo2 />
        </ToolButton>
        <ToolButton label="Uveljavi" shortcut="Ctrl Shift Z" onClick={store.redo} disabled={!store.canRedo}>
          <Redo2 />
        </ToolButton>
        {!layoutLocked && (
          <>
            <Divider />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5 px-2.5" aria-label="Dodaj mizo" title="Dodaj mizo">
                  <Armchair /> <span className="@max-4xl/tb:hidden">Miza</span> <ChevronDown className="size-3.5 text-ink-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-60">
                <DropdownMenuLabel>Dodaj mizo</DropdownMenuLabel>
                {TABLE_SHAPES.map((s) => {
                  const d = TABLE_DEFAULTS[s.value];
                  const n = s.value === "round" || s.value === "oval" || s.value === "halfround" ? d.cfg.count ?? 0 : (d.cfg.top ?? 0) + (d.cfg.right ?? 0) + (d.cfg.bottom ?? 0) + (d.cfg.left ?? 0);
                  return (
                    <DropdownMenuItem key={s.value} onSelect={() => addTable(s.value)}>
                      <ShapeIcon shape={s.value} small />
                      <span className="flex-1">{s.label}</span>
                      <span className="text-[11.5px] text-ink-3">{n} {plural(n, ["sedež", "sedeža", "sedeži", "sedežev"])}</span>
                    </DropdownMenuItem>
                  );
                })}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setBulkOpen(true)}>
                  <LayoutGrid /> Dodaj več miz hkrati …
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5 px-2.5" aria-label="Dodaj element prostora" title="Dodaj element prostora">
                  <Shapes /> <span className="@max-4xl/tb:hidden">Element</span> <ChevronDown className="size-3.5 text-ink-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-[70vh] w-56 overflow-y-auto">
                {ELEMENT_GROUPS.map((g, i) => (
                  <div key={g.label}>
                    {i > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuLabel>{g.label}</DropdownMenuLabel>
                    {g.items.map((shape) => (
                      <DropdownMenuItem key={shape} onSelect={() => addElement(shape)}>
                        <span className="flex-1">{ELEMENT_SHAPES.find((s) => s.value === shape)?.label}</span>
                        <span className="text-[11.5px] text-ink-3">
                          {ELEMENT_DEFAULTS[shape].w / 100} × {ELEMENT_DEFAULTS[shape].h / 100} m
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </div>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Divider />
            <div className="flex items-center rounded-md bg-sunken p-0.5 max-md:hidden">
              <ToolToggle label="Izbiranje" shortcut="V" active={tool === "select"} onClick={() => setTool("select")}>
                <MousePointer2 />
              </ToolToggle>
              <ToolToggle label="Premikanje pogleda" shortcut="H" active={tool === "hand"} onClick={() => setTool("hand")}>
                <Hand />
              </ToolToggle>
            </div>
          </>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-1 px-2.5 max-sm:px-2" aria-label="Pogled" title="Pogled">
              <Eye /> <span className="@max-5xl/tb:hidden">Pogled</span> <ChevronDown className="size-3.5 text-ink-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuCheckboxItem checked={showNames} onCheckedChange={(v) => setShowNames(v === true)}>
              Imena gostov
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={showNumbers} onCheckedChange={(v) => setShowNumbers(v === true)}>
              Številke sedežev
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={byGroup} onCheckedChange={(v) => setByGroup(v === true)}>
              Barve skupin
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={showLegend} onCheckedChange={(v) => setShowLegend(v === true)}>
              Legenda
            </DropdownMenuCheckboxItem>
            {!layoutLocked && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked={doc.room.showGrid} onCheckedChange={(v) => commit((d) => ({ ...d, room: { ...d.room, showGrid: v === true } }))}>
                  Mreža
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked={doc.room.snap} onCheckedChange={(v) => commit((d) => ({ ...d, room: { ...d.room, snap: v === true } }))}>
                  Pripni na mrežo
                </DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setShortcutsOpen(true)}>
                  <Keyboard /> Bližnjice na tipkovnici
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="flex-1" />

        <SaveIndicator state={store.saveState} error={store.saveError} lastSavedAt={store.lastSavedAt} onRetry={() => store.flush()} />

        {!mobile && (
          <Tooltip content="Predlagaj razporeditev za goste brez sedeža">
            <Button variant="secondary" size="sm" onClick={() => setSuggestOpen(true)} disabled={!!suggestion} className="@max-5xl/tb:px-2" aria-label="Predlagaj razporeditev">
              <Sparkles /> <span className="@max-5xl/tb:hidden">Predlagaj</span>
            </Button>
          </Tooltip>
        )}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant={visibility === "hidden" ? "secondary" : "subtle"}
              size="sm"
              className="@max-2xl/tb:px-2"
              aria-label={visibility === "hidden" ? "Objavi sedežni red gostom" : "Sedežni red je objavljen"}
              title={visibility === "hidden" ? "Objavi sedežni red gostom" : "Sedežni red je objavljen"}
            >
              {visibility === "hidden" ? <Eye /> : <Check className="text-yes" />}
              <span className="@max-2xl/tb:hidden">{visibility === "hidden" ? "Objavi" : "Objavljeno"}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-2">
            <div className="px-2 pb-2 pt-1">
              <div className="text-[14px] font-semibold text-ink">Kaj vidijo gostje</div>
              <p className="mt-0.5 text-[12.5px] text-ink-3">Velja za stran z vabilom. Spremembe sedežnega reda so vidne takoj.</p>
            </div>
            {(
              [
                { v: "hidden", t: "Skrito", d: "Gostje sedežnega reda ne vidijo." },
                { v: "own", t: "Samo lasten sedež", d: "Vsak gost vidi svojo mizo in sedež ter načrt brez imen drugih." },
                { v: "full", t: "Celoten načrt", d: "Gostje vidijo celoten načrt z imeni vseh gostov." },
              ] as { v: Visibility; t: string; d: string }[]
            ).map((o) => (
              <button
                key={o.v}
                type="button"
                disabled={visPending}
                onClick={() => changeVisibility(o.v)}
                className={cn("flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left hover:bg-sunken", visibility === o.v && "bg-pine-50 hover:bg-pine-50")}
              >
                <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border", visibility === o.v ? "border-pine-600 bg-pine-600" : "border-line-strong")}>
                  {visibility === o.v && <span className="size-1.5 rounded-full bg-white" />}
                </span>
                <span>
                  <span className="block text-[13.5px] font-medium text-ink">{o.t}</span>
                  <span className="block text-[12.5px] leading-snug text-ink-3">{o.d}</span>
                </span>
              </button>
            ))}
            {visPending && (
              <div className="flex items-center gap-2 px-2 pt-1 text-[12px] text-ink-3">
                <Spinner /> Shranjujem …
              </div>
            )}
          </PopoverContent>
        </Popover>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Izvoz in tisk">
              <Download />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-72">
            <DropdownMenuLabel>Izvoz</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => openExport(`/dogodki/${eventId}/sedezni-red/natisni`)}>
              <Printer /> Predogled tiskanja
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => download(`/api/events/${eventId}/export/seating?format=pdf`)}>
              <FileDown /> Prenesi PDF
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => download(`/api/events/${eventId}/export/seating?format=csv`)}>
              <FileDown /> Seznam gostov po mizah (CSV)
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openExport(`/predogled/${eventId}`)}>
              <Eye /> Predogled strani za goste
            </DropdownMenuItem>
            {!layoutLocked && Object.keys(doc.assignments).length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={() => setClearOpen(true)}>
                  <Trash2 /> Odstrani vse razporeditve …
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {!mobile && (
          <ToolButton label={fullscreen ? "Zapri celozaslonski način" : "Celozaslonski način"} onClick={() => setFullscreen(!fullscreen)}>
            {fullscreen ? <Minimize /> : <Maximize />}
          </ToolButton>
        )}
        {!mobile && !wide && (
          <ToolButton label={rightOpen ? "Skrij lastnosti" : "Prikaži lastnosti"} onClick={() => setRightOpen(!rightOpen)} active={rightOpen}>
            <PanelRight />
          </ToolButton>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* ───────────── Left panel ───────────── */}
        {showLeft && (
          <aside className="no-print flex w-[288px] shrink-0 flex-col border-r border-line bg-surface">
            <div className="flex border-b border-line px-2" role="tablist">
              {(
                [
                  { v: "guests", label: "Gostje", badge: stats.unseated || null, tone: "clay" },
                  { v: "rules", label: "Pravila", badge: conflicts.length || doc.rules.length || null, tone: conflicts.length ? "no" : "neutral" },
                ] as const
              ).map((t) => (
                <button
                  key={t.v}
                  role="tab"
                  aria-selected={leftTab === t.v}
                  onClick={() => setLeftTab(t.v)}
                  className={cn(
                    "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] font-medium",
                    leftTab === t.v ? "border-ink text-ink" : "border-transparent text-ink-2 hover:text-ink",
                  )}
                >
                  {t.label}
                  {t.badge != null && (
                    <span className={cn("rounded-sm px-1.5 text-[11px] tabular", t.tone === "clay" ? "bg-clay-100 text-clay-700" : t.tone === "no" ? "bg-no-soft text-no" : "bg-sunken text-ink-2")}>{t.badge}</span>
                  )}
                </button>
              ))}
            </div>
            {leftTab === "guests" ? (
              guestPanel
            ) : (
              <RulesPanel doc={doc} guests={guests} conflicts={conflicts} commit={commit} tableOf={(id) => (bySeat.get(id) ? idx.get(bySeat.get(id)!)?.obj.id ?? null : null)} onLocate={locate} readOnly={layoutLocked} />
            )}
          </aside>
        )}

        {/* ───────────── Canvas ───────────── */}
        <div className="@container/cv relative min-w-0 flex-1 overflow-hidden bg-[#f1ece4]">
          <EditorCanvas
            store={store}
            doc={doc}
            pz={pz}
            containerRef={canvasRef}
            occupants={occupants}
            selection={selection}
            onSelectionChange={setSelection}
            tool={tool}
            layoutLocked={layoutLocked}
            dropTarget={dropSeat}
            highlight={highlight}
            conflictSeats={conflictSeats}
            showNames={showNames}
            showNumbers={showNumbers}
            armed={!!armed}
            onSeatTap={onSeatTap}
            onSeatGuestDrag={onSeatGuestDrag}
            onBackgroundTap={() => setSeatPop(null)}
            onGestureStart={() => setSeatPop(null)}
            onObjectDoubleClick={(id) => {
              setSelection(new Set([id]));
              if (!wide) setRightOpen(true);
              setTimeout(() => labelRef.current?.focus(), 30);
            }}
          />

          {doc.objects.length === 0 && !layoutLocked && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
              <div className="pointer-events-auto max-w-sm rounded-xl border border-line bg-surface/95 p-6 text-center shadow-md backdrop-blur-sm">
                <div className="mx-auto grid size-11 place-items-center rounded-full bg-pine-50 text-pine-700">
                  <Armchair className="size-5" />
                </div>
                <h2 className="mt-3 font-display text-[19px] font-medium text-ink">Postavite prostor</h2>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">Dodajte mize in elemente prostora, nato goste povlecite na sedeže. Vse se sproti shranjuje.</p>
                <div className="mt-4 flex flex-col gap-2">
                  <Button onClick={() => addTable("round")}>
                    <Plus /> Dodaj okroglo mizo
                  </Button>
                  <Button variant="secondary" onClick={() => setBulkOpen(true)}>
                    <LayoutGrid /> Dodaj več miz hkrati
                  </Button>
                </div>
              </div>
            </div>
          )}
          {doc.objects.length === 0 && layoutLocked && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center text-[13.5px] text-ink-2">Sedežni red še nima miz. Prostor postavite na tablici ali računalniku.</div>
          )}

          {/* Armed: tap a seat */}
          {armed && (
            <FloatingBar>
              <span className="text-[13px] text-ink-2">
                Izberite sedež za <strong className="font-semibold text-ink">{armed.label}</strong>
                {armed.ids.length > 1 ? ` (${armed.ids.length})` : ""}
              </span>
              <Button variant="ghost" size="sm" onClick={() => setArmed(null)}>
                Prekliči
              </Button>
            </FloatingBar>
          )}

          {/* Suggestion preview */}
          {suggestion && (
            <FloatingBar wide>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[13.5px] font-medium text-ink">
                  <Sparkles className="size-4 text-clay-500" />
                  Predlog: {countLabel(suggestion.placed, PEOPLE)} na novih sedežih
                </div>
                {suggestion.notes.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-[12px] leading-snug text-ink-3">
                    {suggestion.notes.slice(0, 3).map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex shrink-0 gap-2">
                <Button variant="secondary" size="sm" onClick={() => setSuggestion(null)}>
                  Zavrzi
                </Button>
                <Button size="sm" onClick={acceptSuggestion}>
                  Sprejmi predlog
                </Button>
              </div>
            </FloatingBar>
          )}

          {/* Selection quick actions on tablets (inspector hidden) */}
          {!wide && !rightOpen && !mobile && selection.size > 0 && !suggestion && !armed && (
            <div className="no-print absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-md">
              <Button variant="ghost" size="sm" onClick={() => setRightOpen(true)}>
                Lastnosti
              </Button>
              <ToolButton label="Zavrti" onClick={() => commit((d) => [...selection].reduce((acc, id) => {
                const o = acc.objects.find((x) => x.id === id);
                return o && !o.locked ? updateObject(acc, id, { rotation: o.rotation + 15 }).doc : acc;
              }, d), { coalesce: "rotate" })}>
                <RotateCw />
              </ToolButton>
              <ToolButton label="Podvoji" onClick={duplicateSelection}>
                <Copy />
              </ToolButton>
              <ToolButton
                label="Zakleni ali odkleni"
                onClick={() => {
                  const all = doc.objects.filter((o) => selection.has(o.id)).every((o) => o.locked);
                  commit((d) => ({ ...d, objects: d.objects.map((o) => (selection.has(o.id) ? { ...o, locked: !all } : o)) }));
                }}
              >
                <Lock />
              </ToolButton>
              <ToolButton label="Izbriši" onClick={deleteSelection}>
                <Trash2 />
              </ToolButton>
            </div>
          )}

          {mobile && mobileHint && !armed && (
            <div className="absolute inset-x-3 top-3 flex items-start gap-2 rounded-lg border border-line bg-surface/95 px-3 py-2 text-[12.5px] leading-snug text-ink-2 shadow-sm">
              <span className="flex-1">Na telefonu lahko posedate goste: tapnite gosta in nato sedež. Mize in prostor uredite na tablici ali računalniku.</span>
              <button type="button" aria-label="Zapri" onClick={() => setMobileHint(false)} className="-mr-1 grid size-6 place-items-center text-ink-3">
                <X className="size-4" />
              </button>
            </div>
          )}

          {/* Zoom */}
          <div className="no-print absolute bottom-3 right-3 flex items-center gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-sm">
            <ToolButton label="Pomanjšaj" shortcut="−" onClick={() => pz.zoomAt(1 / 1.2)}>
              <Minus />
            </ToolButton>
            <button type="button" onClick={() => pz.setView((v) => ({ ...v, scale: 1 }))} className="w-12 text-center text-[12px] font-medium tabular text-ink-2 hover:text-ink" aria-label="Povečava 100 %">
              {Math.round(pz.view.scale * 100)} %
            </button>
            <ToolButton label="Povečaj" shortcut="+" onClick={() => pz.zoomAt(1.2)}>
              <Plus />
            </ToolButton>
            <ToolButton label="Prikaži celoten načrt" shortcut="0" onClick={fitAll}>
              <Maximize2 />
            </ToolButton>
          </div>

          {showLegend && !mobile && (
            <div className="no-print pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-surface/90 max-w-[calc(100%-13rem)] px-3 py-1.5 text-[11.5px] text-ink-2 shadow-sm backdrop-blur-sm @max-3xl/cv:hidden">
              <LegendSwatch fill="#fff" stroke="#c9bfb1" label="Prosto" />
              <LegendSwatch fill="#dce7e1" stroke="#5f8a73" label="Zasedeno" />
              <LegendSwatch fill="#f6eedb" stroke="#c9a75a" label="Morda" />
              <LegendSwatch fill="#fff" stroke="#c9bfb1" dashed label="Rezervirano" />
              <LegendSwatch fill="#eeeae4" stroke="#cfc5b7" hatch label="Ni na voljo" />
              {suggestion && <LegendSwatch fill="#fbf1eb" stroke="#cf8458" dashed label="Predlog" />}
              {conflicts.length > 0 && <LegendSwatch fill="#fff" stroke="#a8473c" label="Krši pravilo" />}
            </div>
          )}
        </div>

        {/* ───────────── Right panel ───────────── */}
        {showRight && !mobile && (
          <aside className={cn("no-print flex w-[300px] shrink-0 flex-col border-l border-line bg-surface", !wide && "absolute bottom-0 right-0 top-12 z-20 shadow-lg")}>
            {!wide && (
              <div className="flex justify-end border-b border-line px-2 py-1">
                <Button variant="ghost" size="icon-xs" aria-label="Zapri lastnosti" onClick={() => setRightOpen(false)}>
                  <X />
                </Button>
              </div>
            )}
            <Inspector
              doc={doc}
              selection={selection}
              guestsById={guestsById}
              commit={commit}
              onSelect={focusObject}
              onDelete={deleteSelection}
              onDuplicate={duplicateSelection}
              onReleased={releasedToast}
              onSeatOpen={(sid) => {
                const p = seatWorldPosition(doc, sid);
                const el = canvasRef.current;
                if (!p || !el) return;
                const r = el.getBoundingClientRect();
                const sx = r.left + p.x * pz.view.scale + pz.view.tx;
                const sy = r.top + p.y * pz.view.scale + pz.view.ty;
                const inside = sx > r.left && sx < r.right && sy > r.top && sy < r.bottom;
                if (!inside) {
                  centerOn(p.x, p.y);
                  setSeatPop({ seatId: sid, x: r.left + r.width / 2, y: r.top + r.height / 2 });
                } else setSeatPop({ seatId: sid, x: sx, y: sy });
              }}
              labelRef={labelRef}
              readOnly={layoutLocked}
              stats={stats}
            />
          </aside>
        )}
      </div>

      {/* ───────────── Overlays ───────────── */}
      <SeatPopover
        seatId={seatPop?.seatId ?? null}
        anchor={seatPop}
        onClose={() => setSeatPop(null)}
        doc={doc}
        guests={guests}
        seated={new Set(bySeat.keys())}
        onAssign={(aid, sid) => doAssign(aid, sid)}
        onUnassign={(sid) => {
          const r = unassign(doc, [sid]);
          if (r.skipped) toast.error("Sedež je zaklenjen.");
          else commit(r.doc);
        }}
        onSeatPatch={(sid, p) => commit((d) => updateSeat(d, sid, p))}
      />

      {gd.drag && (
        <div className="pointer-events-none fixed z-[70] flex items-center gap-1.5 rounded-full border border-pine-200 bg-surface px-3 py-1.5 text-[13px] font-medium text-ink shadow-lg" style={{ left: gd.drag.x + 12, top: gd.drag.y + 12 }}>
          <span className="size-2 rounded-full bg-pine-500" />
          {gd.drag.payload.label}
          {gd.drag.payload.attendeeIds.length > 1 && <span className="rounded-sm bg-pine-50 px-1.5 text-[11px] tabular text-pine-700">{gd.drag.payload.attendeeIds.length}</span>}
          {gd.drag.target?.kind === "panel" && gd.drag.payload.fromSeat && <span className="text-[12px] font-normal text-ink-3">· odstrani s sedeža</span>}
        </div>
      )}

      <SuggestDialog open={suggestOpen} onOpenChange={setSuggestOpen} unseatedYes={unseatedYes} unseatedMaybe={unseatedMaybe} freeSeats={freeSeats} onRun={runSuggestion} />
      <BulkTablesDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        doc={doc}
        onAdd={(objs) => {
          commit(addObjects(doc, objs));
          setSelection(new Set(objs.map((o) => o.id)));
          const b = unionBounds(objs);
          if (b) pz.fit({ minX: Math.min(0, b.minX), minY: Math.min(0, b.minY), maxX: Math.max(b.maxX, doc.room.width), maxY: Math.max(b.maxY, doc.room.height) }, 48);
        }}
      />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title="Odstranim vse razporeditve?"
        description="Vsi gostje bodo odstranjeni s sedežev, razen tistih na zaklenjenih sedežih. Mize in prostor ostanejo. Dejanje lahko razveljavite."
        confirmLabel="Odstrani razporeditve"
        destructive
        onConfirm={clearAssignments}
      />
      <ConflictDialog
        open={store.saveState === "conflict"}
        busy={conflictBusy}
        onReload={async () => {
          setConflictBusy(true);
          try {
            await store.reloadFromServer();
            setSuggestion(null);
            toast.success("Naložena je najnovejša različica.");
          } catch {
            toast.error("Nalaganje ni uspelo. Preverite povezavo.");
          } finally {
            setConflictBusy(false);
          }
        }}
        onOverwrite={async () => {
          setConflictBusy(true);
          try {
            await store.overwriteServer();
          } catch {
            toast.error("Shranjevanje ni uspelo. Preverite povezavo.");
          } finally {
            setConflictBusy(false);
          }
        }}
      />

      {mobile && (
        <Dialog open={guestSheet} onOpenChange={setGuestSheet}>
          <DialogContent title="Gostje" description="Tapnite gosta in nato sedež na načrtu." className="h-[85dvh] [&>div:last-child]:flex [&>div:last-child]:flex-col [&>div:last-child]:p-0">
            {guestPanel}
          </DialogContent>
        </Dialog>
      )}

    </div>
  );
}

/* ───────────── small pieces ───────────── */

function notComing(n: number) {
  return plural(n, ["ne prihaja več in nima več sedeža", "ne prihajata več in nimata več sedeža", "ne prihajajo več in nimajo več sedeža", "ne prihajajo več in nimajo več sedeža"]);
}

function ToolButton({ label, shortcut, onClick, disabled, active, children }: { label: string; shortcut?: string; onClick: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip content={label} shortcut={shortcut} side="bottom">
      <Button variant={active ? "subtle" : "ghost"} size="icon-sm" aria-label={label} onClick={onClick} disabled={disabled}>
        {children}
      </Button>
    </Tooltip>
  );
}

function ToolToggle({ label, shortcut, active, onClick, children }: { label: string; shortcut: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip content={label} shortcut={shortcut} side="bottom">
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        onClick={onClick}
        className={cn("grid size-7 place-items-center rounded-[6px] text-ink-2 hover:text-ink [&_svg]:size-4", active && "bg-surface text-ink shadow-sm")}
      >
        {children}
      </button>
    </Tooltip>
  );
}

function Divider() {
  return <span className="mx-1 h-5 w-px bg-line max-sm:hidden" />;
}

function FloatingBar({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div
      className={cn(
        "no-print absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-line bg-surface px-3.5 py-2 shadow-md animate-in fade-in-0 slide-in-from-top-1",
        wide ? "w-[min(620px,calc(100%-24px))]" : "max-w-[calc(100%-24px)]",
      )}
    >
      {children}
    </div>
  );
}

function LegendSwatch({ fill, stroke, label, dashed, hatch }: { fill: string; stroke: string; label: string; dashed?: boolean; hatch?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden>
        <defs>
          <pattern id={`lg-h`} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" fill="#eeeae4" />
            <line x1="0" y1="0" x2="0" y2="4" stroke="#d5ccbf" strokeWidth="1.6" />
          </pattern>
        </defs>
        <rect x="1" y="1" width="12" height="10" rx="3" fill={hatch ? "url(#lg-h)" : fill} stroke={stroke} strokeWidth="1.4" strokeDasharray={dashed ? "2.5 1.5" : undefined} />
      </svg>
      {label}
    </span>
  );
}

function SaveIndicator({ state, error, lastSavedAt, onRetry }: { state: string; error: string | null; lastSavedAt: number | null; onRetry: () => void }) {
  if (state === "saving" || state === "pending")
    return (
      <span className="mr-1 flex items-center gap-1.5 text-[12px] text-ink-3" aria-live="polite">
        <Spinner className="size-3.5" /> <span className="@max-6xl/tb:hidden">Shranjujem …</span>
      </span>
    );
  if (state === "offline")
    return (
      <Tooltip content="Spremembe bodo shranjene, ko bo povezava spet vzpostavljena.">
        <button type="button" onClick={onRetry} className="mr-1 flex items-center gap-1.5 text-[12px] font-medium text-maybe">
          <CloudOff className="size-4" /> <span className="@max-6xl/tb:hidden">Brez povezave</span>
        </button>
      </Tooltip>
    );
  if (state === "error")
    return (
      <Tooltip content={error ?? "Shranjevanje ni uspelo."}>
        <button type="button" onClick={onRetry} className="mr-1 flex items-center gap-1.5 text-[12px] font-medium text-no">
          <CircleAlert className="size-4" /> <span className="@max-6xl/tb:hidden">Ni shranjeno · poskusi znova</span>
        </button>
      </Tooltip>
    );
  if (state === "conflict") return null;
  return (
    <Tooltip content={lastSavedAt ? `Shranjeno ob ${new Date(lastSavedAt).toLocaleTimeString("sl-SI", { hour: "2-digit", minute: "2-digit" }).replace(":", ".")}` : "Vse spremembe so shranjene."}>
      <span className="mr-1 flex items-center gap-1.5 text-[12px] text-ink-3" aria-live="polite">
        <CloudCheck className="size-4" /> <span className="@max-6xl/tb:hidden">Shranjeno</span>
      </span>
    </Tooltip>
  );
}
