import { Show } from "solid-js";
import { useDragAndDrop } from "./drag-and-drop-context";

/**
 * The element following the pointer while it is dragged: a copy of its
 * markup. A palette item (new) is placed in the viewport, a moved element in
 * the canvas.
 */
export function DragGhost() {
  const dnd = useDragAndDrop();
  const cd = () => dnd?.currentDragging;

  const start = () => {
    const d = cd();
    const event = dnd.draggingEvent();
    if (event) return event;
    const rect = dnd.container()?.getBoundingClientRect();
    return {
      x: d.initialPosition.x - (!d.isNew && rect ? rect.left : 0),
      y: d.initialPosition.y - (!d.isNew && rect ? rect.top : 0),
    };
  };

  return (
    <Show when={cd()}>
      {(d) => (
        <div
          ref={(el) => dnd.setGhost(el)}
          class={`pointer-events-none ${d().isNew ? "fixed" : "absolute"}`}
          style={{
            width: `${d().size.width}px`,
            height: `${d().size.height}px`,
            left: `${start().x}px`,
            top: `${start().y}px`,
            transform: `translate(-${d().offset.x}px, -${d().offset.y}px)`,
            transition: "none",
            "z-index": 9999,
          }}
        >
          <div class={d().class} innerHTML={d().ref?.innerHTML} />
        </div>
      )}
    </Show>
  );
}
