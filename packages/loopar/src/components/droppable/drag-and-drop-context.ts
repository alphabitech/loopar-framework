import { createContext, useContext } from "react";

/*
 * The designer's drag & drop context object and its hook, apart from
 * DragAndDropProvider (DragAndDropContext.jsx). The provider renders
 * <Droppable> and <DragGhost>, which read this context: with context and
 * provider in one module that was an import cycle, and an HMR update inside a
 * cycle re-runs it — a new context object the mounted provider no longer
 * feeds (the designer lost its drag state until a reload). This module
 * imports nothing of the app, so such an update never re-runs it.
 */

export const DOWN = "down";
export const UP = "up";

export const DragAndDropContext = createContext<any>({
  currentDragging: null,
  setCurrentDragging: () => { },
  movementRef: { current: null },
  subscribeToMovement: () => () => { },
  draggingEvent: null,
  setDraggingEvent: () => { },
  handleDrop: () => { },
  dragging: false,
  setDragging: () => { },
  initializedDragging: false,
  setInitializedDragging: () => { },
  dropZone: null,
  setDropZone: () => { },
  baseElements: [],
  setGlobalPosition: () => { },
  verticalDirectionRef: { current: DOWN },
  ghostDomRef: { current: null },
  draggingEventRef: { current: null },
});

export const useDragAndDrop = () => useContext(DragAndDropContext);
