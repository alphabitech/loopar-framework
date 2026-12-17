import { Show } from "solid-js";
import { FormLabel as BaseFormLabel } from "@cn/components/ui/form";

export function FormLabel(props: Record<string, any>) {
  return (
    <Show when={!props.dontHaveLabel}>
      <BaseFormLabel class={props.field?.isInvalid ? "text-red-400" : undefined}>
        {props.data?.label || props.field?.name}
      </BaseFormLabel>
    </Show>
  );
}
