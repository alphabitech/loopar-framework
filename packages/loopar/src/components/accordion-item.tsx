import { Show } from "solid-js";
import { ChevronDown } from "@@tools/icons";
import { Droppable } from "@droppable";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import { useAccordion } from "@accordion";
import { isOn } from "./base/content-lines.ts";

/**
 * One question/answer of an accordion: `title` is the question, `text` the
 * plain answer (used for
 * the FAQ structured data); extra blocks can be dropped below it.
 */
export default function AccordionItem(props?) {
  const designer = useDesigner();
  const accordion = useAccordion();
  const data = (): Record<string, any> => props.data || {};

  return (
    <details
      class={cn("group px-4 [&_summary::-webkit-details-marker]:hidden", props.class)}
      style={props.style}
      name={accordion.group && !designer.designing ? accordion.group : undefined}
      open={designer.designing || isOn(data().open)}
    >
      <summary class="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium">
        <span>{data().title || "Question"}</span>
        <ChevronDown class="size-4 shrink-0 transition-transform duration-200 group-open:rotate-180" />
      </summary>
      <div class="pb-4 text-muted-foreground">
        <Show when={data().text}><p class="whitespace-pre-line text-pretty">{data().text}</p></Show>
        <Droppable {...props} class="space-y-4" />
      </div>
    </details>
  );
}

AccordionItem.metaFields = () => [
  {
    group: "custom",
    elements: {
      open: { element: SWITCH, data: { label: "Open by Default" } },
    },
  },
];
