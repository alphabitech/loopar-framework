import { For, Show } from "solid-js";
import { Checkbox } from "@cn/components/ui/checkbox";
import { cn } from "@cn/lib/utils";
import { groupOptions } from "./options.ts";

/**
 * Multiple choice shown as visible checkboxes (instead of chips in a
 * combobox), grouped under their headings. `max` stops new checks once
 * reached.
 */
export function ChoiceList(props: Record<string, any>) {
  const reached = () => props.max > 0 && props.values.length >= props.max;
  const id = (v?) => `${props.name}-${String(v).replace(/[^\w-]/g, "_")}`;

  return (
    <div class="space-y-3" role="group">
      <For each={groupOptions(props.options)}>
        {(group) => (
          <fieldset class="space-y-2">
            <Show when={group.group}>
              <legend class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.group}</legend>
            </Show>
            <div class={cn("flex gap-3", props.horizontal ? "flex-row flex-wrap gap-x-6" : "flex-col")}>
              <For each={group.options}>
                {(o) => {
                  const value = () => String(o.value);
                  const checked = () => props.values.includes(value());
                  return (
                    <label for={id(value())} class="flex items-center gap-2 text-sm">
                      <Checkbox
                        id={id(value())}
                        checked={checked()}
                        disabled={props.disabled || (!checked() && reached())}
                        onCheckedChange={(on) => props.onChange(on ? [...props.values, value()] : props.values.filter((v) => v !== value()))}
                      />
                      {o.formattedValue || o.label || value()}
                    </label>
                  );
                }}
              </For>
            </div>
          </fieldset>
        )}
      </For>
    </div>
  );
}
