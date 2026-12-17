import { createEffect, createSignal } from "solid-js";
import type { JSX } from "@solidjs/web";
import { DragAndDropContext, DOWN, UP, type DragAndDropApi, type Dragging, type Movement } from "./drag-and-drop-context";
import { DragGhost } from "./DragGhost.tsx";
import { dropZoneAt } from "./drop-rules";
import { Droppable } from "@droppable";
import { getNodeKey } from "@global/prune-doc-structure";
const MOVEMENT_THRESHOLD = 30;

export function completeDrop({ elements, targetKey, dropped, globalPosition }: Record<string, any>) {
  const droppedKey = getNodeKey(dropped.el);
  function insert(nodes?) {
    let changed = false;
    const result = nodes.map(node => {
      if (!node.data) return node;

      if (getNodeKey(node) === targetKey) {
        const filtered = (node.elements || []).filter(
          child => getNodeKey(child) !== droppedKey
        );
        filtered.splice(globalPosition, 0, dropped.el);
        changed = true;
        return { ...node, elements: filtered };
      }

      const children = node.elements;
      if (!children || children.length === 0) return node;

      const newChildren = insert(children);
      if (newChildren === children) return node;

      changed = true;
      return { ...node, elements: newChildren };
    });
    return changed ? result : nodes;
  }

  function remove(nodes?) {
    let changed = false;
    const result = nodes.map(node => {
      if (!node.data) return node;

      if (getNodeKey(node) === dropped.parentKey && dropped.parentKey !== targetKey) {
        const filtered = (node.elements || []).filter(
          child => getNodeKey(child) !== droppedKey
        );
        changed = true;
        return { ...node, elements: filtered };
      }

      const children = node.elements;
      if (!children || children.length === 0) return node;

      const newChildren = remove(children);
      if (newChildren === children) return node;

      changed = true;
      return { ...node, elements: newChildren };
    });
    return changed ? result : nodes;
  }

  return remove(insert(elements));
}


/**
 * The designer canvas: the drop zones of the design and the drag state they
 * share. A drag starts on pointerdown (palette item or element), follows the
 * pointer with a ghost and, once past MOVEMENT_THRESHOLD, shows a placeholder
 * in the drop zone under it; pointerup drops there (`onDrop(elements)`).
 */
export function DragAndDropProvider(props: { metaComponents: any[]; data: Record<string, any>; node: string; onDrop?: (elements: any[]) => void; children?: JSX.Element }) {
  const [dropZone, setDropZone] = createSignal<string | null>(null, { ownedWrite: true });
  const [currentDragging, setCurrentDraggingSignal] = createSignal<Dragging | null>(null, { ownedWrite: true });
  const [dragging, setDragging] = createSignal(false, { ownedWrite: true });
  const [initializedDragging, setInitializedDragging] = createSignal(false, { ownedWrite: true });
  // Plain mirrors: pointer handlers read the latest state between flushes.
  let cd: Dragging | null = null;
  let zone: string | null = null;
  let globalPosition: number | null = null;
  let movement: Movement = null;
  let draggingEvent: { x: number; y: number } | null = null;
  // Unknown until the pointer has moved a few pixels: no auto-scroll before that
  // (a drag started near the bottom edge would scroll the page under it).
  let verticalDirection: string | null = null;
  let lastY: number | undefined;
  let ghost: HTMLElement | null = null;
  let container: HTMLDivElement | null = null;
  let frame = 0;
  let pending: { clientX: number; clientY: number } | null = null;
  const subscribers = new Set<(m: Movement) => void>();

  const setCurrentDragging = (d: Dragging | null) => {
    cd = d;
    draggingEvent = null;
    setCurrentDraggingSignal(d);
  };
  const setZone = (node: string | null) => {
    zone = node;
    setDropZone(node);
  };
  const publishMovement = (next: Movement) => {
    movement = next;
    subscribers.forEach((cb) => cb(next));
  };

  const placeGhost = (clientX: number, clientY: number) => {
    if (!cd || !container) return;
    const rect = container.getBoundingClientRect();
    draggingEvent = {
      x: clientX - (!cd.isNew ? rect.left : 0),
      y: clientY - (!cd.isNew ? rect.top : 0),
    };
    if (ghost) {
      ghost.style.left = `${draggingEvent.x}px`;
      ghost.style.top = `${draggingEvent.y}px`;
    }
  };

  /** pointermove's preventDefault blocks native scrolling: scroll the window from the pointer instead. */
  const autoScroll = (clientY: number) => {
    if (!cd) return;
    const speed = 10;
    const buffer = 50;
    const top = clientY - cd.offset.y;
    const bottom = top + cd.size.height;
    if (verticalDirection === UP && top <= buffer) window.scrollTo(0, window.scrollY - speed);
    else if (verticalDirection === DOWN && bottom > window.innerHeight - buffer) window.scrollBy(0, speed);
  };

  const flushPointer = () => {
    frame = 0;
    const p = pending;
    pending = null;
    if (!p || !cd) return;
    placeGhost(p.clientX, p.clientY);
    autoScroll(p.clientY);
    const ref = movement ?? cd.initialPosition;
    const crossed = Math.abs(p.clientY - ref.y) > MOVEMENT_THRESHOLD || Math.abs(p.clientX - ref.x) > MOVEMENT_THRESHOLD;
    if (crossed) {
      if (!dragging()) setDragging(true);
      const under = dropZoneAt(p.clientX, p.clientY, cd);
      if (under && under !== zone) setZone(under);
      if (!movement || movement.x !== p.clientX || movement.y !== p.clientY) publishMovement({ x: p.clientX, y: p.clientY });
    }
  };

  const completeDropAt = (target: string | null, dropped: Dragging) => {
    const next = completeDrop({
      elements: [{ node: props.node, data: props.data, elements: props.metaComponents || [] }],
      targetKey: target,
      dropped,
      globalPosition,
    })[0].elements || [];
    setDragging(false);
    props.onDrop?.(next);
  };

  const handleDrop = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (frame) { cancelAnimationFrame(frame); flushPointer(); }

    const moved = movement;
    const target = zone;
    const dropped = cd;

    setInitializedDragging(false);
    setZone(null);
    setCurrentDragging(null);
    if (moved && dropped) completeDropAt(target, dropped);
    else setDragging(false);
    publishMovement(null);
  };

  // Window listeners while something is held.
  createEffect(currentDragging, (d) => {
    if (!d) return;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";

    const onMove = (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      if (!cd || !initializedDragging()) return;
      pending = { clientX: e.clientX, clientY: e.clientY };

      const HYSTERESIS = 4;
      if (typeof lastY !== "number") lastY = e.clientY;
      else if (Math.abs(e.clientY - lastY) > HYSTERESIS) {
        verticalDirection = e.clientY < lastY ? UP : DOWN;
        lastY = e.clientY;
      }
      placeGhost(e.clientX, e.clientY);
      if (!frame) frame = requestAnimationFrame(flushPointer);
    };
    const protectTouch = (e: TouchEvent) => {
      if (!draggingEvent) return;
      e.preventDefault();
      e.stopPropagation();
    };

    window.addEventListener("touchstart", protectTouch, { passive: false });
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", handleDrop, { passive: false });

    return () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      pending = null;
      lastY = undefined;
      verticalDirection = null;
      document.body.style.userSelect = "auto";
      document.body.style.cursor = "auto";
      window.removeEventListener("touchstart", protectTouch);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", handleDrop);
    };
  });

  const api: DragAndDropApi = {
    get currentDragging() { return currentDragging(); },
    setCurrentDragging,
    get dropZone() { return dropZone(); },
    setDropZone: setZone,
    get dragging() { return dragging(); },
    get initializedDragging() { return initializedDragging(); },
    setInitializedDragging,
    movement: () => movement,
    subscribeToMovement: (cb) => { subscribers.add(cb); return () => subscribers.delete(cb); },
    setGlobalPosition: (p) => { globalPosition = p; },
    verticalDirection: () => verticalDirection ?? DOWN,
    handleDrop,
    setGhost: (el) => { ghost = el; },
    container: () => container,
    draggingEvent: () => draggingEvent,
  };

  return (
    <DragAndDropContext value={api}>
      <div ref={(el) => { container = el; }} class="relative overflow-hidden">
        <DragGhost />
        <Droppable class="min-h-20 rounded p-4" elements={props.metaComponents} node={props.node} data={{ ...props.data }} />
        {props.children}
      </div>
    </DragAndDropContext>
  );
}
