import { createMemo, createSignal, omit, onCleanup, onSettled, Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { ElementTitle } from "@element-title";
import { HiddenContext, useHidden } from "@context/hidden-context";
import { useDroppable } from "../../droppable/DroppableContext.tsx";
import { useDesigner } from "@context/designer-context";
import { useDragAndDrop } from "@@droppable/drag-and-drop-context";
import { cn } from "@cn/lib/utils";
import { getNodeKey } from "@global/prune-doc-structure";
import { elementsDict } from "@global/element-definition";

// Layout containers get their own hue so nested structure reads at a glance
// (section → row → col). Rest = dashed at reduced alpha; hover/selected = full
// color. Literal class strings so Tailwind can see them.
const TONES: Record<string, any> = {
  section: {
    rest: "outline-sky-600/60 dark:outline-sky-400/55",
    active: "outline-sky-600 dark:outline-sky-400",
    chip: "bg-sky-600 text-white dark:bg-sky-400 dark:text-sky-950",
  },
  row: {
    rest: "outline-amber-600/60 dark:outline-amber-400/55",
    active: "outline-amber-600 dark:outline-amber-400",
    chip: "bg-amber-600 text-white dark:bg-amber-400 dark:text-amber-950",
  },
  col: {
    rest: "outline-emerald-600/60 dark:outline-emerald-400/55",
    active: "outline-emerald-600 dark:outline-emerald-400",
    chip: "bg-emerald-600 text-white dark:bg-emerald-400 dark:text-emerald-950",
  },
  default: {
    rest: "outline-primary/45",
    active: "outline-primary",
    chip: "bg-primary text-primary-foreground",
  },
};
TONES.grid = TONES.row;

const toneOf = (element?) => TONES[element] || TONES.default;

/**
 * An element on the designer canvas: hover/selection outline, its title chip
 * (edit, delete), click to select and press-and-move to drag it.
 */
export function DesignElement(props: { element: Record<string, any>; Comp: any; parent?: any; parentKey?: string; def?: any }) {
  const designer = useDesigner();
  const dnd = useDragAndDrop();
  const droppable = useDroppable();
  const parentHidden = useHidden();
  const [hover, setHover] = createSignal(false, { ownedWrite: true });
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  let box!: HTMLDivElement;

  const nodeKey = () => props.element.node ?? getNodeKey(props.element);
  const elementProps = () => omit(props.element, "node");
  const elementName = () => props.element.element;
  const isDroppable = () => (globalThis as any).elementIsDroppable(elementName());
  const isParentHidden = () => !!(typeof parentHidden === "function" ? parentHidden() : parentHidden);

  // The drop zone measures its children to place the dragged one.
  onSettled(() => {
    const key = nodeKey();
    if (!props.element.data || !key || !droppable) return;
    droppable.__REFS__[key] = box;
    return () => { delete droppable.__REFS__[key]; };
  });
  onCleanup(() => clearTimeout(hoverTimer));

  const handleMouseOver = (isHover: boolean) => {
    if (designer.designerModeType === "preview" || dnd?.currentDragging) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => setHover(isHover), 30);
  };

  const disabled = () => !!(props.element.data && (props.element.data.hidden || props.element.data.disabled));

  // True from pointerdown until pointerup (or drop): the source element gets
  // the placeholder's dashed treatment, so the drag reads as started even
  // before the pointer crosses the movement threshold.
  const isBeingDragged = () => designer.designing && dnd?.currentDragging?.node === nodeKey();

  const className = createMemo(() => cn(
    "rounded-sm p-1",
    designer.designing && "shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),inset_0_-1px_0_0_rgba(0,0,0,0.2)]",
    props.element.class,
    disabled() && "p-2",
    isDroppable() && designer.designing && [
      "shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),inset_0_-1px_0_0_rgba(0,0,0,0.3)]",
      [COL, PANEL].includes(elementName()) && "h-full",
    ],
    isBeingDragged() && "border-2 border-dashed border-primary/70 opacity-60",
    "px-2",
  ));

  const dragStart = (point: { clientX: number; clientY: number }) => {
    const rect = box.getBoundingClientRect();
    dnd.setDropZone(props.parentKey);
    dnd.setCurrentDragging({
      node: nodeKey(),
      parentKey: props.parentKey,
      el: {
        node: nodeKey(),
        data: { ...props.element.data },
        element: elementName(),
        elements: props.element.elements,
      },
      ref: box,
      initialPosition: { x: point.clientX, y: point.clientY },
      offset: { x: point.clientX - rect.x, y: point.clientY - rect.y },
      size: { width: rect.width, height: rect.height },
      class: className(),
    });
  };

  const handlePointerDown = (e: PointerEvent) => {
    if (!designer.dragEnabled || e.button !== 0 || !dnd) return;
    const interactive = (e.target as HTMLElement).closest(
      "input, textarea, [contenteditable], .ProseMirror, .milkdown, .no-drag"
    );
    if (interactive) return;
    e.stopPropagation();

    const downX = e.clientX;
    const downY = e.clientY;
    const THRESHOLD = 6;
    let started = false;

    const onMove = (me: PointerEvent) => {
      if (Math.abs(me.clientX - downX) <= THRESHOLD && Math.abs(me.clientY - downY) <= THRESHOLD) return;
      started = true;
      cleanup();
      dnd.setInitializedDragging(true);
      dragStart({ clientX: downX, clientY: downY });
    };
    const onUp = () => {
      cleanup();
      if (started || !designer.designing) return;
      const selected = designer.updatingElement && getNodeKey(designer.updatingElement) === nodeKey();
      designer.handleEditElement(selected ? null : nodeKey());
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const isActive = () => hover() && !dnd?.dragging;
  const isSelected = () => designer.designing && designer.updatingElement && getNodeKey(designer.updatingElement) === nodeKey();
  const tone = () => toneOf(elementName());
  const isLayout = () => elementsDict[elementName()]?.def?.group === "layout";
  // Inline elements (link, button) keep their own width, so a flex row of
  // them looks in the designer the way it renders.
  const isInline = () => elementsDict[elementName()]?.def?.inline === true;
  // Type label: containers show it on hover and while selected; leaves only on hover.
  const showTypeLabel = () => designer.designing && !isBeingDragged() && (isActive() || (isSelected() && isDroppable()));

  return (
    <Show when={!isParentHidden()} fallback={<Dynamic component={props.Comp} {...elementProps()} node={nodeKey()} />}>
      <HiddenContext value={disabled}>
        <div
          class={cn(
            "relative h-auto",
            isInline() ? "w-auto" : "w-full",
            className(),
            designer.designing && isDroppable() && !isActive() && !isSelected() && ["outline outline-1 outline-dashed outline-offset-2", tone().rest],
            designer.designing && isActive() && !isSelected() && ["outline outline-1 outline-solid outline-offset-2", tone().active],
            isSelected() && ["outline outline-2 outline-solid outline-offset-2", isLayout() ? tone().active : "outline-primary"],
          )}
          ref={box}
          data-node-key={nodeKey()}
          onPointerOver={(e) => {
            e.stopPropagation();
            handleMouseOver(true);
          }}
          onPointerOut={() => handleMouseOver(false)}
          onPointerDown={handlePointerDown}
        >
          <Show when={showTypeLabel()}>
            <span class={cn(
              "pointer-events-none absolute left-0 top-0 z-11 select-none",
              "rounded-br-sm rounded-tl-sm px-1.5 text-[10px] font-semibold uppercase leading-4 tracking-wide",
              tone().chip,
            )}>
              {String(elementName() || "").replaceAll("_", " ")}
            </span>
          </Show>
          <Show when={designer.designerModeType !== "preview"}>
            <ElementTitle element={props.element} active={isActive() || isSelected()} isDroppable={isDroppable()} />
          </Show>
          <Show when={disabled()}>
            <div class="absolute left-0 top-0 z-1 h-full w-full rounded bg-stone-700/60" />
          </Show>
          <Dynamic component={props.Comp} {...elementProps()} node={nodeKey()} />
        </div>
      </HiddenContext>
    </Show>
  );
}
