import { Show } from "solid-js";
import { cn } from "@cn/lib/utils";
import { Droppable } from "@droppable";

/**
 * Print element: a titled section (title + rule), the paper counterpart of a
 * form's card / tab — same look as the automatic format's sections. Holds any
 * elements (rows, doc_fields, tables…).
 */
export default function DocSection(props?) {
  return (
    <section class={cn("lp-section", props.class)}>
      <Show when={props.data?.label}><h3 class="lp-section-title">{props.data.label}</h3></Show>
      <Droppable {...props} class="lp-stack" />
    </section>
  );
}

DocSection.dontHaveMetaElements = ["name", "text"];
