import { Show } from "solid-js";
import { Trash2Icon } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { useDesigner } from "@context/designer-context";
import { getNodeKey } from "@global/prune-doc-structure";
import { elementsDict } from "@global/element-definition";
import Icon from "@icon";

/** The chip on an element in the designer: delete, and its icon (opens its properties). */
export function ElementTitle(props: { element: Record<string, any>; active: boolean; isDroppable?: boolean; class?: string }) {
  const designer = useDesigner();
  const title = () => props.element.elementTitle || props.element.element || "";
  const key = () => getNodeKey(props.element);
  const icon = () => elementsDict[props.element.element]?.def?.icon || "code";

  return (
    <Show when={title()}>
      <span
        class={cn(
          "absolute right-0 top-0 z-11 flex items-center gap-0.5 rounded px-1.5 py-0.5",
          "border border-zinc-600/60 bg-zinc-800/95 shadow-md backdrop-blur-sm",
          "transition-opacity duration-150",
          props.active ? "opacity-100" : "pointer-events-none opacity-0",
          props.class,
        )}
      >
        <div class={cn("no-drag flex items-center pr-1 transition-opacity duration-150", props.active ? "opacity-100" : "hidden opacity-0")}>
          <div
            class="cursor-pointer px-2 py-0.5 hover:bg-destructive/70"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              designer.handleDeleteElement(key());
            }}
          >
            <Trash2Icon class="h-4 w-4 text-gray-400" strokeWidth={2} />
          </div>
        </div>
        <span
          class="cursor-pointer font-semibold leading-none text-primary"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            designer.handleEditElement(key());
          }}
        >
          <Icon data={{ icon: icon() }} class="h-5 w-5" />
        </span>
      </span>
    </Show>
  );
}
