import { Show } from "solid-js";
import { cn } from "@cn/lib/utils";
import { PrintValue, PrintTable } from "@loopar/print/structure";
import { printKind } from "@loopar/print/format-value";

/**
 * Kinds a read-only view shows as their value (the rest keep their control):
 * `bool` keeps its checkbox/switch (made inert by BaseInput), `skip` (secrets,
 * style fields, rich JSON editors) keeps whatever it renders today.
 */
export const readsAsValue = (element?, data?) => !["bool", "skip"].includes(printKind(element, data));

/**
 * A field in a read-only view (the `view` entry, `readOnly` view option):
 * its label and its value in an inert box the size of the input — the form
 * keeps its layout, nothing is editable. Values are formatted like on paper
 * (@loopar/print): link titles, options, dates, money, child tables…
 */
export function ReadField(props: { element?: string; data?: Record<string, any>; value?: any; el?: any; withoutLabel?: boolean }) {
  const data = () => props.data || {};
  const kind = () => printKind(props.element, data());
  const label = () => data().label || data().name;

  return (
    <div class="lp-read-field flex flex-col gap-2" data-read-field={data().name}>
      <Show when={!props.withoutLabel && label()}>
        <div class="text-sm font-medium leading-none text-muted-foreground">{label()}</div>
      </Show>
      <div
        class={cn(
          "lp-read-value min-h-10 w-full rounded-md px-3 py-2 text-sm text-foreground",
          kind() === "table" ? "px-0 py-0" : "bg-muted/60",
          kind() === "multiline" && "whitespace-pre-wrap",
        )}
      >
        <Show when={kind() === "table"} fallback={<PrintValue element={props.element} data={data()} value={props.value} />}>
          <PrintTable el={props.el} value={props.value} />
        </Show>
      </div>
    </div>
  );
}
