import { createContext, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useDragAndDrop } from "./drag-and-drop-context";

/** A drop zone: its pointer handlers, whether a drag is over it, and its children's DOM nodes (by key). */
export type DroppableApi = {
  droppableEvents: Record<string, (e: PointerEvent) => void>;
  readonly droppable: boolean;
  readonly dragOver: boolean;
  __REFS__: Record<string, HTMLElement | undefined>;
};

export const DroppableContext = createContext<DroppableApi | null>(null);

export const useDroppable = () => useContext(DroppableContext);

export function DroppableContextProvider(props: { node: string; element?: string; children?: JSX.Element } & Record<string, any>) {
  const dnd = useDragAndDrop();
  const refs: Record<string, HTMLElement | undefined> = {};

  const value: DroppableApi = {
    // The zone under the pointer is found by the provider (dropZoneAt): it also
    // works over an element's frame, where no inner container gets the events.
    droppableEvents: {
      onPointerUp: (e) => { if (dnd?.currentDragging) dnd.handleDrop(e); },
    },
    droppable: true,
    get dragOver() {
      return !!dnd && dnd.dragging && dnd.dropZone === props.node && !!dnd.currentDragging && props.node !== dnd.currentDragging.node;
    },
    __REFS__: refs,
  };

  return <DroppableContext value={value}>{props.children}</DroppableContext>;
}
