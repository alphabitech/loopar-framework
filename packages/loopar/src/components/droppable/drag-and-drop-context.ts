import { createContext, useContext } from "solid-js";

/*
 * The designer's drag & drop context object and its hook, apart from
 * DragAndDropProvider (DragAndDropContext.tsx). The provider renders
 * <Droppable> and <DragGhost>, which read this context: with context and
 * provider in one module that was an import cycle, and an HMR update inside a
 * cycle re-runs it — a new context object the mounted provider no longer
 * feeds. This module imports nothing of the app.
 */

export const DOWN = "down";
export const UP = "up";

export type Dragging = {
  isNew?: boolean;
  node: string;
  parentKey?: string;
  el: Record<string, any>;
  ref: HTMLElement;
  initialPosition: { x: number; y: number };
  offset: { x: number; y: number };
  size: { width: number; height: number };
  class?: string;
};

export type Movement = { x: number; y: number } | null;

/** What a drop zone and a draggable element read; values are getters over the provider's signals. */
export type DragAndDropApi = {
  readonly currentDragging: Dragging | null;
  setCurrentDragging: (d: Dragging | null) => void;
  readonly dropZone: string | null;
  setDropZone: (node: string | null) => void;
  readonly dragging: boolean;
  readonly initializedDragging: boolean;
  setInitializedDragging: (on: boolean) => void;
  /** The pointer once the drag crossed the movement threshold (null before). */
  movement: () => Movement;
  subscribeToMovement: (cb: (m: Movement) => void) => () => void;
  setGlobalPosition: (position: number | null) => void;
  verticalDirection: () => string;
  handleDrop: (e: PointerEvent) => void;
  setGhost: (el: HTMLElement | null) => void;
  container: () => HTMLElement | null;
  draggingEvent: () => { x: number; y: number } | null;
};

export const DragAndDropContext = createContext<DragAndDropApi | null>(null);

export const useDragAndDrop = () => useContext(DragAndDropContext);
