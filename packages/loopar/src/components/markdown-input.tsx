import BaseInput, { useBaseInput } from "@base-input";
import { FormControl, FormDescription, FormLabel } from "@cn/components/ui/form";
import { TiptapMarkdownEditor } from "./markdown/tiptap-editor.tsx";

/** A markdown field of a form, edited with Tiptap (markdown/tiptap-editor.tsx). */
export default function MarkdownInput(props?) {
  const { renderInput, data } = useBaseInput(props);

  return renderInput((field) => (
    <>
      {!props.dontHaveLabel && <FormLabel>{data.label}</FormLabel>}
      <FormControl>
        <TiptapMarkdownEditor value={field.value || ""} onChange={field.onChange} />
      </FormControl>
      {data.description && <FormDescription>{data.description}</FormDescription>}
    </>
  ));
}

MarkdownInput.metaFields = () => BaseInput.metaFields();
