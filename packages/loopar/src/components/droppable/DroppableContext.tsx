import { createContext, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useDragAndDrop } from "./drag-and-drop-context";
import { elementsDict } from "@global/element-definition";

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

  const setDropZone = (e: PointerEvent) => {
    const cd = dnd?.currentDragging;
    if (!cd || cd.node === props.node) return;
    e.preventDefault();
    if (props.element === ROW && cd.el.element !== COL) return;
    // Elements that only live inside one container (col → row, tab → tabs…).
    const requiredParent = elementsDict[cd.el?.element]?.def?.parent;
    if (requiredParent && props.element !== requiredParent) return;
    dnd.setDropZone(props.node);
  };

  const value: DroppableApi = {
    droppableEvents: {
      onPointerEnter: setDropZone,
      onPointerOver: setDropZone,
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
