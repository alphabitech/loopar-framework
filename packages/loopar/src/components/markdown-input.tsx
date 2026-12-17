import { Show } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import Markdown from "@markdown";
import {
  FormControl,
  FormDescription,
  FormLabel,
} from "@cn/components/ui/form";

export default function MarkdownInput(props?){
  const {renderInput, data} = useBaseInput(props);

  return renderInput((field) => (
    <>
      <Show when={!props.dontHaveLabel}><FormLabel>{data.label}</FormLabel></Show>
      <FormControl>
        <Markdown
          data={{ get value() { return field.value; } }}
          onChange={field.onChange}
        />
      </FormControl>
      <Show when={data.description}>
        <FormDescription>{data.description}</FormDescription>
      </Show>
    </>
  ));
}

MarkdownInput.metaFields = () => BaseInput.metaFields();
