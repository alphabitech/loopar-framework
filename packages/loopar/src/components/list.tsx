import { For, Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { DynamicIcon } from "@icon";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import { parseLines, isOn, rootProps } from "./base/content-lines.ts";

const SAMPLE = "First item\nSecond item\nThird item";
const COLUMNS = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3" };

/** Bulleted, checked or numbered list — one item per line. */
export default function List(props?) {
  const designer = useDesigner();
  const data = (): Record<string, any> => props.data || {};
  const items = () => parseLines(data().items || (designer.designing ? SAMPLE : ""));
  const ordered = () => isOn(data().ordered);

  return (
    <Show when={items().length}>
      <div {...rootProps(props)}>
        <Dynamic component={ordered() ? "ol" : "ul"} class={cn("grid gap-x-8 gap-y-3", COLUMNS[data().columns] || "")}>
          <For each={items()} keyed={false}>{(item, i) => (
            <li class="flex items-start gap-3">
              <Show
                when={ordered()}
                fallback={<DynamicIcon icon={{ value: data().icon || "Check" }} class="mt-0.5 size-5 shrink-0 text-primary" />}
              >
                <span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {i + 1}
                </span>
              </Show>
              <span class="text-pretty">{item()[0]}</span>
            </li>
          )}</For>
        </Dynamic>
      </div>
    </Show>
  );
}

List.dontHaveMetaElements = ["text"];

List.metaFields = () => [
  {
    group: "custom",
    elements: {
      items: {
        element: TEXTAREA,
        data: { label: "Items", description: "One item per line.", rows: 6 },
      },
      ordered: { element: SWITCH, data: { label: "Numbered" } },
      icon: { element: ICON_INPUT, data: { label: "Icon", description: "Bullet icon (default: Check)." } },
      columns: {
        element: SELECT,
        data: { label: "Columns", options: [{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "3", label: "3" }] },
      },
    },
  },
];
