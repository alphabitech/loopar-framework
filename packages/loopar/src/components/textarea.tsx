import { Show } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import {
  FormControl,
  FormDescription,
  FormLabel
} from "@cn/components/ui/form";
import { Textarea } from "@cn/components/ui/textarea"

export default function TextArea(props?) {
  const { renderInput, data } = useBaseInput(props);

  return renderInput((field) => (
    <>
      <FormLabel>{data.label}</FormLabel>
      <FormControl>
        <Textarea
          name={field.name}
          value={field.value ?? ""}
          onInput={field.onInput}
          onBlur={field.onBlur}
          placeholder={data.placeholder || data.label}
          class="border border-input rounded-md bg-transparent"
          rows={parseInt(data.rows, 10) || 6}
          {...(data.max_length ? { maxlength: parseInt(data.max_length, 10) || undefined } : {})}
          disabled={[1, "1", true, "true"].includes(data.disabled) || undefined}
        />
      </FormControl>
      <Show when={data.description}>
        <FormDescription>{data.description}</FormDescription>
      </Show>
    </>
  ));
}

 TextArea.metaFields = () => {
  return [
    ...BaseInput.metaFields(),
    {
      group: "form",
      elements: {
        rows: { element: INPUT, data: { format: "int", description: "Visible lines (default 6)." } },
        min_length: { element: INPUT, data: { label: "Min length", format: "int" } },
        max_length: { element: INPUT, data: { label: "Max length", format: "int" } },
      },
    },
  ];
}
