import { For, Show } from "solid-js";
import { X } from "@@tools/icons";
import { __ } from "@global/i18n";

/**
 * Chips of the values of a `multiple` select / connection, each removable.
 * With `hrefOf`, the label links to its record (a plain click calls `onOpen`).
 */
export function SelectedChips(props: Record<string, any>) {
  return (
    <Show when={props.values.length}>
      <div class="mb-1 flex flex-wrap gap-1">
        <For each={props.values}>
          {(v) => (
            <span class="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-sm text-secondary-foreground">
              <Show when={props.hrefOf} fallback={props.labelOf(v)}>
                <a
                  href={props.hrefOf(v)}
                  class="hover:underline underline-offset-2"
                  onClick={(e) => {
                    if (!props.onOpen || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    props.onOpen(v);
                  }}
                >
                  {props.labelOf(v)}
                </a>
              </Show>
              <Show when={!props.disabled}>
                <button type="button" aria-label={`${__("Remove")} ${v}`} onClick={() => props.onRemove(v)} class="opacity-60 hover:opacity-100">
                  <X class="size-3" />
                </button>
              </Show>
            </span>
          )}
        </For>
      </div>
    </Show>
  );
}

/** Shared designer fields of `multiple` (select and connection). */
export const multipleMetaFields = () => ({
  multiple: { element: SWITCH, data: { label: "Multiple", description: "Allow several values (stored as a JSON list)." } },
  min_items: { element: INPUT, data: { label: "Min values", format: "int", description: "With Multiple." } },
  max_items: { element: INPUT, data: { label: "Max values", format: "int", description: "With Multiple." } },
  display: {
    element: SELECT,
    data: {
      label: "Display",
      options: "chips:Chips (searchable list)\ncheckboxes:Checkboxes",
      description: "With Multiple: how the choices are shown.",
    },
  },
});
