import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";

/**
 * Loopar's drag and drop: pointer events (mouse, touch and pen with one code
 * path), no library. The same mechanics the designer uses — a movement
 * threshold before a drag starts, a ghost that follows the pointer, window
 * and container auto-scroll, one frame of work per animation frame — for any
 * view:
 *
 *   <DragGroup onDrop={({ active, over, list }) => …}>
 *     // a list whose items can be reordered (rows, columns)
 *     const list = useSortableList("rows", { axis: "y" });   <tbody ref={list.ref}>
 *     // something that can be dragged (an item of a list, a card)
 *     const drag = useDraggable(id, { data, list: "rows" }); <tr ref={drag.ref}><td {...drag.handleProps}>
 *     // something that can receive a drop (a kanban column, a tree node)
 *     const drop = useDropTarget(id, { accepts: (data) => … }); <div ref={drop.ref}> drop.isOver
 *   </DragGroup>
 *
 * onDrop receives the dragged item ({ id, data, list, index }), the drop
 * target under the pointer ({ id, data } or null) and, over a sortable list,
 * the position it was dropped at ({ id, index }: the index once the item is
 * out of its old place, what an array move expects).
 *
 * Nothing renders while dragging except the hooks whose state changes (the
 * dragged item, the target entering/leaving): the ghost and the insertion
 * line are DOM the engine moves itself.
 */

type Axis = "x" | "y";

export type DragItem = { id: any; data?: any; list?: string | null; index?: number };
export type DropInfo = {
  active: DragItem;
  over: { id: any; data?: any } | null;
  list: { id: string; index: number } | null;
};

type DraggableEntry = { id: any; el: HTMLElement | null; data?: any; list?: string | null; disabled?: boolean };
type TargetEntry = { id: any; el: HTMLElement | null; data?: any; accepts?: (data: any, id: any) => boolean; disabled?: boolean };
type ListEntry = { id: string; el: HTMLElement | null; axis: Axis; accepts?: (data: any, id: any) => boolean };

// Each element carries its own entry: the same id can be on the page twice
// (a table's sticky header copy, the same record in two places).
const TARGET = "__loopDropTarget";
const LIST = "__loopSortList";

type GroupState = { activeId: any; overId: any };

const THRESHOLD = 6;          // px the pointer moves before a mouse/pen drag starts
const TOUCH_DELAY = 180;      // ms a finger rests before a touch drag starts (shorter moves scroll)
const TOUCH_TOLERANCE = 8;    // px a finger may move during that wait
const EDGE = 48;              // px from an edge where auto-scroll starts
const SPEED = 14;             // px per frame at the edge

function createGroup(onDropRef: { current?: (info: DropInfo) => void }, onStartRef: { current?: (item: DragItem) => void }, onEndRef: { current?: (item: DragItem) => void }) {
  const listeners = new Set<() => void>();
  let state: GroupState = { activeId: null, overId: null };

  const setState = (next: Partial<GroupState>) => {
    const merged = { ...state, ...next };
    if (merged.activeId === state.activeId && merged.overId === state.overId) return;
    state = merged;
    listeners.forEach((l) => l());
  };

  // ----- one drag session -----
  let session: null | {
    id: any; item: DragItem; el: HTMLElement; pointerId: number; touch: boolean;
    startX: number; startY: number; x: number; y: number; dx: number; dy: number;
    started: boolean; timer: any; raf: number; ghost?: HTMLElement; line?: HTMLElement;
    dropList: { id: string; index: number } | null; prevOpacity?: string; over: TargetEntry | null;
  } = null;

  const itemsOf = (listEl: HTMLElement) =>
    Array.from(listEl.querySelectorAll<HTMLElement>("[data-drag-id]"))
      .filter((el) => el.closest("[data-sort-list]") === listEl);

  const accepted = (entry: { accepts?: (d: any, id: any) => boolean; disabled?: boolean } | undefined) =>
    !!entry && !entry.disabled && (!entry.accepts || entry.accepts(session!.item.data, session!.id));

  const scrollParent = (el: HTMLElement | null) => {
    for (let n = el?.parentElement; n && n !== document.body; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (/(auto|scroll)/.test(s.overflowX + s.overflowY) && (n.scrollWidth > n.clientWidth || n.scrollHeight > n.clientHeight)) return n;
    }
    return null;
  };

  const startDrag = () => {
    const s = session!;
    s.started = true;
    const rect = s.el.getBoundingClientRect();
    s.dx = s.startX - rect.left;
    s.dy = s.startY - rect.top;

    // The ghost: a copy of the dragged element that follows the pointer.
    const ghost = s.el.cloneNode(true) as HTMLElement;
    ghost.removeAttribute("data-drag-id");
    Object.assign(ghost.style, {
      position: "fixed", left: "0px", top: "0px", margin: "0", width: `${rect.width}px`, height: `${rect.height}px`,
      pointerEvents: "none", zIndex: "9999", opacity: "0.9", boxShadow: "0 8px 24px rgba(0,0,0,.25)",
      transform: `translate(${rect.left}px, ${rect.top}px)`, boxSizing: "border-box", display: getComputedStyle(s.el).display === "table-row" ? "table" : "",
    });
    // A table row's cells keep their widths in the copy.
    if (s.el.tagName === "TR") {
      const cells = s.el.children;
      Array.from(ghost.children).forEach((c: any, i) => { c.style.width = `${(cells[i] as HTMLElement).getBoundingClientRect().width}px`; });
      ghost.classList.add("bg-background");
    }
    ghost.setAttribute("aria-hidden", "true");
    document.body.appendChild(ghost);
    s.ghost = ghost;

    // The insertion line over a sortable list.
    const line = document.createElement("div");
    Object.assign(line.style, { position: "fixed", zIndex: "9998", pointerEvents: "none", display: "none", background: "hsl(var(--primary))", borderRadius: "2px" });
    document.body.appendChild(line);
    s.line = line;

    s.prevOpacity = s.el.style.opacity;
    s.el.style.opacity = "0.35";
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";
    setState({ activeId: s.id });
    onStartRef.current?.(s.item);
    frame();
  };

  const frame = () => {
    const s = session;
    if (!s || !s.started) return;
    s.raf = 0;
    s.ghost!.style.transform = `translate(${s.x - s.dx}px, ${s.y - s.dy}px)`;

    // What is under the pointer (the ghost and the line ignore the pointer).
    let over: TargetEntry | null = null;
    let listHit: { id: string; el: HTMLElement; axis: Axis } | null = null;
    // The element under the pointer and its ancestors (elementsFromPoint skips
    // table rows: a row is found through its cells).
    for (let el = document.elementFromPoint(s.x, s.y) as HTMLElement | null; el; el = el.parentElement) {
      const t: TargetEntry | undefined = (el as any)[TARGET];
      if (!over && t && t.el === el && accepted(t)) over = t;
      const l: ListEntry | undefined = (el as any)[LIST];
      if (!listHit && l && l.el === el && (!l.accepts || l.accepts(s.item.data, s.id))) listHit = { id: l.id, el, axis: l.axis };
      if (over && listHit) break;
    }
    s.over = over;
    setState({ overId: over ? over.id : null });

    // Over a sortable list: where the item would go, and the line there.
    s.dropList = null;
    const line = s.line!;
    if (listHit) {
      const items = itemsOf(listHit.el).filter((el) => el !== s.el);
      const along = listHit.axis === "y" ? s.y : s.x;
      let index = items.length;
      for (let i = 0; i < items.length; i++) {
        const r = items[i].getBoundingClientRect();
        if (along < (listHit.axis === "y" ? r.top + r.height / 2 : r.left + r.width / 2)) { index = i; break; }
      }
      s.dropList = { id: listHit.id, index };
      const box = listHit.el.getBoundingClientRect();
      const ref = items[index] || items[items.length - 1];
      const r = ref ? ref.getBoundingClientRect() : box;
      const atEnd = !items[index];
      if (listHit.axis === "y") {
        const y = ref ? (atEnd ? r.bottom : r.top) : box.top;
        Object.assign(line.style, { display: "block", left: `${box.left}px`, top: `${y - 1}px`, width: `${box.width}px`, height: "3px" });
      } else {
        const x = ref ? (atEnd ? r.right : r.left) : box.left;
        Object.assign(line.style, { display: "block", left: `${x - 1}px`, top: `${r.top}px`, width: "3px", height: `${r.height}px` });
      }
    } else {
      line.style.display = "none";
    }

    // Auto-scroll: the window near its top/bottom, the scrolling box of the
    // list or target near its sides (a wide kanban, a long table).
    let scrolled = false;
    if (s.y < EDGE) { window.scrollBy(0, -SPEED); scrolled = true; }
    else if (s.y > window.innerHeight - EDGE) { window.scrollBy(0, SPEED); scrolled = true; }
    const box = scrollParent(listHit?.el || over?.el || s.el);
    if (box) {
      const r = box.getBoundingClientRect();
      if (s.x < r.left + EDGE && box.scrollLeft > 0) { box.scrollLeft -= SPEED; scrolled = true; }
      else if (s.x > r.right - EDGE && box.scrollLeft < box.scrollWidth - box.clientWidth) { box.scrollLeft += SPEED; scrolled = true; }
    }
    // Keep scrolling while the pointer rests at an edge.
    if (scrolled) s.raf = requestAnimationFrame(frame);
  };

  const schedule = () => {
    if (session && session.started && !session.raf) session.raf = requestAnimationFrame(frame);
  };

  const onMove = (e: PointerEvent) => {
    const s = session;
    if (!s || e.pointerId !== s.pointerId) return;
    s.x = e.clientX;
    s.y = e.clientY;
    const moved = Math.hypot(s.x - s.startX, s.y - s.startY);
    if (!s.started) {
      if (s.touch) {
        // A finger that moves before the delay is scrolling: let it.
        if (moved > TOUCH_TOLERANCE) end(false);
        return;
      }
      if (moved > THRESHOLD) startDrag();
      return;
    }
    e.preventDefault();
    schedule();
  };

  // While a touch drag runs, the page must not scroll under the finger.
  const blockTouch = (e: TouchEvent) => { if (session?.started) e.preventDefault(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && session?.started) { e.preventDefault(); end(false); } };
  const onUp = (e: PointerEvent) => { if (session && e.pointerId === session.pointerId) end(true); };
  const onCancel = (e: PointerEvent) => { if (session && e.pointerId === session.pointerId) end(false); };
  // A click right after a drag must not reach the dragged element (a link, a row that opens).
  const swallowClick = (e: MouseEvent) => { e.stopPropagation(); e.preventDefault(); };

  const end = (drop: boolean) => {
    const s = session;
    if (!s) return;
    session = null;
    clearTimeout(s.timer);
    if (s.raf) cancelAnimationFrame(s.raf);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("touchmove", blockTouch);
    window.removeEventListener("keydown", onKey, true);
    if (!s.started) return;

    if (drop) frame();
    const target = s.over;
    s.ghost?.remove();
    s.line?.remove();
    s.el.style.opacity = s.prevOpacity || "";
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    window.addEventListener("click", swallowClick, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallowClick, true), 0);
    setState({ activeId: null, overId: null });
    onEndRef.current?.(s.item);

    if (!drop) return;
    const over = target ? { id: target.id, data: target.data } : null;
    if (!over && !s.dropList) return;
    onDropRef.current?.({ active: s.item, over, list: s.dropList });
  };

  const begin = (entry: DraggableEntry, e: PointerEvent | React.PointerEvent) => {
    if (!entry?.el || entry.disabled || session) return;
    if (e.button !== 0 || !e.isPrimary) return;
    const id = entry.id;
    const el = entry.el;
    const listEl = entry.list ? el.closest<HTMLElement>("[data-sort-list]") : null;
    const index = listEl ? itemsOf(listEl).indexOf(el) : undefined;
    const touch = e.pointerType === "touch";
    session = {
      id, el, pointerId: e.pointerId, touch, item: { id, data: entry.data, list: entry.list ?? null, index },
      startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, dx: 0, dy: 0,
      started: false, timer: 0, raf: 0, dropList: null, over: null,
    };
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("touchmove", blockTouch, { passive: false });
    window.addEventListener("keydown", onKey, true);
    if (touch) session.timer = setTimeout(() => { if (session && !session.started) startDrag(); }, TOUCH_DELAY);
  };

  return {
    begin,
    get: () => state,
    subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
    destroy: () => end(false),
  };
}

type Group = ReturnType<typeof createGroup>;
const DragGroupContext = createContext<Group | null>(null);

/** A set of draggables, lists and targets that work together, and what a drop does. */
export function DragGroup({ onDrop, onDragStart, onDragEnd, children }: {
  onDrop: (info: DropInfo) => void;
  /** A drag started (the pointer moved past the threshold). */
  onDragStart?: (item: DragItem) => void;
  /** A drag ended, dropped or cancelled (Escape, lost pointer); runs before onDrop. */
  onDragEnd?: (item: DragItem) => void;
  children: ReactNode;
}) {
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;
  const onStartRef = useRef(onDragStart);
  onStartRef.current = onDragStart;
  const onEndRef = useRef(onDragEnd);
  onEndRef.current = onDragEnd;
  const [group] = useState(() => createGroup(onDropRef, onStartRef, onEndRef));
  useEffect(() => () => group.destroy(), [group]);
  return <DragGroupContext.Provider value={group}>{children}</DragGroupContext.Provider>;
}

const useGroup = () => {
  const group = useContext(DragGroupContext);
  if (!group) throw new Error("useDraggable / useDropTarget / useSortableList need a <DragGroup>");
  return group;
};

const noSubscribe = () => () => {};

/** The id being dragged in the group (null when none): renders only when it changes. */
export function useDragActive() {
  const group = useContext(DragGroupContext);
  return useSyncExternalStore(group ? group.subscribe : noSubscribe, () => group?.get().activeId ?? null, () => null);
}

/**
 * Something that can be dragged. Put `ref` on the element that moves and
 * `handleProps` on what starts the drag (the same element, or a grip).
 */
export function useDraggable(id: any, { data, list, disabled }: { data?: any; list?: string | null; disabled?: boolean } = {}) {
  const group = useGroup();
  const entry = useRef<DraggableEntry>({ id, el: null });
  entry.current.id = id;
  entry.current.data = data;
  entry.current.list = list ?? null;
  entry.current.disabled = !!disabled;

  const ref = useCallback((el: HTMLElement | null) => {
    entry.current.el = el;
    if (el) el.dataset.dragId = String(id);
  }, [id]);

  const isDragging = useSyncExternalStore(group.subscribe, () => group.get().activeId === id, () => false);

  const handleProps = useMemo(() => ({
    onPointerDown: (e: React.PointerEvent) => group.begin(entry.current, e),
    style: { touchAction: "manipulation" as const, cursor: disabled ? undefined : "grab" },
    "data-drag-handle": "",
  }), [group, id, disabled]);

  return { ref, handleProps, isDragging };
}

/** Something that can receive a drop; `accepts` decides for the dragged item's data. */
export function useDropTarget(id: any, { data, accepts, disabled }: { data?: any; accepts?: (data: any, id: any) => boolean; disabled?: boolean } = {}) {
  const group = useGroup();
  const entry = useRef<TargetEntry>({ id, el: null });
  entry.current.id = id;
  entry.current.data = data;
  entry.current.accepts = accepts;
  entry.current.disabled = !!disabled;

  const ref = useCallback((el: HTMLElement | null) => {
    entry.current.el = el;
    if (el) { (el as any)[TARGET] = entry.current; el.dataset.dropId = String(id); }
  }, [id]);

  const isOver = useSyncExternalStore(group.subscribe, () => group.get().overId === id, () => false);
  return { ref, isOver };
}

/** A list whose items (draggables with `list: id`, inside it) can be reordered or dropped into. */
export function useSortableList(id: string, { axis = "y", accepts }: { axis?: Axis; accepts?: (data: any, itemId: any) => boolean } = {}) {
  useGroup();
  const entry = useRef<ListEntry>({ id, el: null, axis });
  entry.current.id = id;
  entry.current.axis = axis;
  entry.current.accepts = accepts;

  const ref = useCallback((el: HTMLElement | null) => {
    entry.current.el = el;
    if (el) { (el as any)[LIST] = entry.current; el.dataset.sortList = id; }
  }, [id]);

  return { ref };
}

/** Moves an item of an array to a new index (the `list.index` of a drop). */
export function arrayMove<T>(items: T[], from: number, to: number): T[] {
  const next = items.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
