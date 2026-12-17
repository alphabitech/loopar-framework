import elementManage from "@@tools/element-manage";
import loopar from "loopar";
import { useDragAndDrop } from "../droppable/drag-and-drop-context";
import Icon from "@icon";
import { elementsDict } from "@global/element-definition";

const itemClass = "w-full bg-card/70 rounded transition-colors";

/** An element of the palette: press and drag it onto the canvas to create one. */
export function DesignElement(props: { element: Record<string, any> }) {
  const dnd = useDragAndDrop();
  let box!: HTMLDivElement;

  const elementToCreate = () => {
    const name = props.element.element;
    const { key, label } = elementManage.elementName(name);
    // Only fields get a starting label ("Input3"); content elements start
    // empty — their texts are their own props (title, text…).
    const writable = elementsDict[name]?.def?.isWritable;
    return { element: name, node: key, data: writable ? { label } : {} };
  };

  const dragStart = (e: PointerEvent) => {
    if (!dnd) return;
    const el = elementToCreate();
    const rect = box.getBoundingClientRect();
    dnd.setInitializedDragging(true);
    dnd.setCurrentDragging({
      isNew: true,
      node: el.node,
      el,
      ref: box,
      initialPosition: { x: e.clientX, y: e.clientY },
      offset: { x: e.clientX - rect.x, y: e.clientY - rect.y },
      size: { width: rect.width, height: rect.height },
      class: itemClass + " mb-4",
    });
  };

  return (
    <div class={itemClass} ref={box} onPointerDown={dragStart}>
      <a class="flex w-full cursor-pointer flex-col items-center rounded border p-2 shadow transition-colors hover:bg-muted/50">
        <Icon data={{ icon: props.element.icon }} class="h-8 w-8" />
        <small class="user-select-none w-full truncate text-center text-muted-foreground">
          {loopar.utils.humanize(props.element.element)}
        </small>
      </a>
    </div>
  );
}
