import { createMemo, createSignal, onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import { cn } from "@cn/lib/utils";
import MetaComponent from "@meta-component";
import { domProps } from "@@tools/dom-props";
import { useDragAndDrop, UP } from "./drag-and-drop-context";
import { useDroppable } from "./DroppableContext";
import { getNodeKey } from "@global/prune-doc-structure";

/**
 * A drop zone of the designer: its elements, and while something is dragged
 * over it a placeholder where it would land (computed from the pointer and
 * the children's boxes). The dragged element leaves its own zone as soon as
 * the drag starts moving.
 */
export function DroppableContainer(props: { node: string; elements?: any[]; class?: string; Component?: string; children?: JSX.Element } & Record<string, any>) {
  const dnd = useDragAndDrop();
  const droppable = useDroppable();
  const [position, setPosition] = createSignal<number | null>(null, { ownedWrite: true });

  /** Index the dragged element would take among the zone's other children. */
  const indexAt = (movement: { x: number; y: number }) => {
    const cd = dnd.currentDragging;
    const boxes = Object.entries(droppable.__REFS__)
      .filter(([key, el]) => el && el.isConnected && key !== cd.node)
      .map(([, el]) => el.getBoundingClientRect())
      .sort((a, b) => a.y - b.y || a.x - b.x);
    if (!boxes.length) return 0;

    const top = movement.y - cd.offset.y;
    const bottom = top + cd.size.height;
    const up = dnd.verticalDirection() === UP;
    for (let i = 0; i < boxes.length; i++) {
      const rect = boxes[i];
      if (up ? top < rect.y + rect.height * 0.75 : rect.y + rect.height * 0.25 > bottom) return i;
    }
    return boxes.length;
  };

  onSettled(() => dnd.subscribeToMovement((movement) => {
    if (!movement || dnd.dropZone !== props.node || !dnd.currentDragging || dnd.currentDragging.node === props.node) return;
    const i = indexAt(movement);
    if (i !== position()) setPosition(i);
    dnd.setGlobalPosition(i);
  }));

  // The placeholder: one per zone (a stable item for the list's keys).
  const placeholder = () => {
    const cd = dnd.currentDragging;
    return cd ? (
      <div
        style={{ "max-height": `${cd.size.height}px` }}
        class={cn(cd.class, "pointer-events-none border-2 border-dashed border-primary/70 opacity-60")}
        innerHTML={cd.ref?.innerHTML}
      />
    ) : null;
  };

  const elements = createMemo(() => {
    const base = props.elements || [];
    const cd = dnd.currentDragging;
    if (!dnd.dragging || !cd) return base;
    const shown = base.filter((el) => getNodeKey(el) !== cd.node);
    const at = position();
    if (dnd.dropZone !== props.node || at == null || cd.node === props.node) return shown;
    const next = [...shown];
    next.splice(Math.min(at, next.length), 0, placeholder);
    return next;
  });

  return (
    <Dynamic
      component={props.Component && props.Component !== "fragment" ? props.Component : "div"}
      {...domProps(props)}
      {...droppable.droppableEvents}
      class={cn(
        "h-full min-h-20 w-full space-y-3 p-1 py-3 pt-4",
        droppable.dragOver && "bg-gradient-to-r from-slate-400/30 to-slate-600/60 shadow",
        props.class,
      )}
    >
      {props.children}
      <MetaComponent elements={elements()} parentKey={props.node} />
    </Dynamic>
  );
}
