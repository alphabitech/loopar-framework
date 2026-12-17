import { For, Show } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import loopar from "loopar";
import { RadioGroup, RadioGroupItem } from "@cn/components/ui/radio-group";
import { Checkbox } from "@cn/components/ui/checkbox";
import { FormControl, FormDescription, FormLabel } from "@cn/components/ui/form";
import { multipleValues } from "@global/element-definition";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/** "value:Label" lines → [{ value, label }]. */
const parseOptions = (options?) => String(options ?? "")
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line) => {
    const i = line.indexOf(":");
    return i >= 0 ? { value: line.slice(0, i), label: line.slice(i + 1) } : { value: line, label: line };
  });

/**
 * Visible choices: radio buttons (one value) or, with `multiple`, a group of
 * checkboxes (a JSON list of values). Options: one per line, value:Label.
 */
export default function MetaRadioGroup(props?) {
  const { renderInput, data } = useBaseInput(props);
  const options = parseOptions(data.options);
  const multiple = loopar.utils.trueValue(data.multiple);
  const horizontal = data.layout === "horizontal";
  const disabled = loopar.utils.trueValue(data.disabled);
  const listClass = cn("flex gap-3", horizontal ? "flex-row flex-wrap gap-x-6" : "flex-col");

  return renderInput((field) => {
    const id = (v?) => `${field.name}-${String(v).replace(/[^\w-]/g, "_")}`;
    const selected = () => multipleValues(field.value);

    return (
      <>
        <Show when={!props.dontHaveLabel}><FormLabel>{data.label}</FormLabel></Show>
        <FormControl>
          <Show
            when={multiple}
            fallback={
              <RadioGroup class={listClass} value={field.value ?? ""} onValueChange={(v) => field.onChange(v)} disabled={disabled}>
                <For each={options}>{(option) => (
                  <RadioGroupItem id={id(option.value)} value={option.value} class="text-sm">
                    <label for={id(option.value)} class="text-sm">{__(option.label)}</label>
                  </RadioGroupItem>
                )}</For>
              </RadioGroup>
            }
          >
            <div class={listClass} role="group" aria-label={data.label}>
              <For each={options}>{(option) => (
                <label for={id(option.value)} class="flex items-center gap-2 text-sm">
                  <Checkbox
                    id={id(option.value)}
                    checked={selected().includes(option.value)}
                    disabled={disabled}
                    onCheckedChange={(on) => {
                      const current = selected();
                      const next = on ? [...new Set([...current, option.value])] : current.filter((v) => v !== option.value);
                      field.onChange(JSON.stringify(next));
                    }}
                  />
                  {__(option.label)}
                </label>
              )}</For>
            </div>
          </Show>
        </FormControl>
        <Show when={data.description}><FormDescription>{data.description}</FormDescription></Show>
      </>
    );
  });
}

MetaRadioGroup.metaFields = () => [
  ...BaseInput.metaFields(),
  {
    group: "form",
    elements: {
      options: { element: TEXTAREA, data: { description: "One option per line: value or value:Label." } },
      multiple: { element: SWITCH, data: { label: "Multiple", description: "Checkboxes: several values (stored as a JSON list)." } },
      layout: {
        element: SELECT,
        data: { label: "Layout", options: [{ value: "vertical", label: "Vertical" }, { value: "horizontal", label: "Horizontal" }] },
      },
    },
  },
];
