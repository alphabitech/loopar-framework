import { Show } from "solid-js";
import loopar from "loopar";
import { cn } from "@cn/lib/utils";
import { usePrintRecord, usePrintDesign, printDesignFieldOptions } from "@loopar/print/record";
import { PrintValue } from "@loopar/print/structure";
import { printKind, isEmptyValue } from "@loopar/print/format-value";

/**
 * Print element: one field of the record being printed (label + formatted
 * value, same formatting as the automatic format). While designing it shows
 * the field it is bound to.
 */
const humanize = (name?) => loopar.utils.Capitalize(String(name || "").replaceAll("_", " "));

export default function DocField(props?) {
  const record = usePrintRecord();
  const design = usePrintDesign();
  const data = (): Record<string, any> => props.data || {};

  const showLabel = () => !["0", 0, false, "false"].includes(data().show_label);
  const className = () => cn("lp-field", loopar.utils.trueValue(data().inline) && "lp-field-inline", props.class);

  if (!record) {
    const label = () => data().label || design().fields.find((f) => f.name === data().field)?.label || humanize(data().field);
    return (
      <div class={className()}>
        <Show when={showLabel()}><div class="lp-label">{label() || "Field"}</div></Show>
        <div class="lp-value lp-placeholder-muted">{data().field ? `{${data().field}}` : "Pick a field in the element editor"}</div>
      </div>
    );
  }

  const node = () => record.fields.get(data().field);
  const value = () => record.data[data().field];
  const shown = () => {
    if (!node()) return false;
    // Nothing to print: no label left hanging (a yes/no always has a value).
    if (printKind(node().element, node().data) !== "bool" && isEmptyValue(value())) return false;
    // A number that may be left out when it is zero (a rounding, a discount).
    if (["1", 1, true, "true"].includes(data().hide_zero) && Number(value()) === 0) return false;
    return true;
  };

  return (
    <Show when={shown()}>
      <div class={className()}>
        <Show when={showLabel()}><div class="lp-label">{data().label || node().data?.label || humanize(data().field)}</div></Show>
        <div class={node().element === "textarea" ? "lp-value lp-multiline" : "lp-value"}>
          <PrintValue element={node().element} data={node().data} value={value()} />
        </div>
      </div>
    </Show>
  );
}

DocField.dontHaveMetaElements = ["name", "text"];

DocField.metaFields = () => [
  {
    group: "content",
    elements: {
      field: { element: SELECT, data: { label: "Field", options: printDesignFieldOptions({ tables: false }) } },
      show_label: { element: SWITCH, data: { label: "Show label", default_value: 1 } },
      inline: { element: SWITCH, data: { label: "Label beside the value" } },
      hide_zero: { element: SWITCH, data: { label: "Hide when zero" } },
    },
  },
];
