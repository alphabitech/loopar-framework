import { Show, untrack } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import fileManager from "@@file/file-manager";
import { FileDrop } from "@@file/file-drop";
import {
  FormControl,
  FormLabel
} from "@cn/components/ui/form";

const isPrivate = (data: Record<string, any> = {}) => [1, "1", true, "true"].includes(data.private);

/** Files uploaded, picked from the library or linked from the web. */
const FileInput = (props?) => {
  const { renderInput, data } = useBaseInput(props);

  return renderInput((field) => {
    // Read once: the drop zone owns the files from here on (it reports changes).
    const files = untrack(() => fileManager.getMappedFiles(field.value));

    return (
      <>
        <Show when={data.label}><FormLabel>{data.label}</FormLabel></Show>
        <FormControl>
          <div
            class={`h-10 w-full border bg-slate-300/50 p-3 shadow-md dark:bg-slate-700/50 ${files.length ? "has-files" : ""}`}
            style={{ "min-height": "270px" }}
          >
            <div class="h-full bg-background p-2">
              <FileDrop
                data={data}
                files={files}
                // A private file is only ever uploaded by the person sending it.
                origins={isPrivate(data) ? ["Local", "Trash"] : props.origins}
                onChange={(e) => field.onChange(e)}
                inModal={true}
              />
            </div>
          </div>
        </FormControl>
      </>
    );
  });
};

FileInput.metaFields = () => {
  return [
    ...BaseInput.metaFields(),
    [
      {
        group: "form",
        elements: {
          accept: { element: INPUT, data: { label: "Accept", placeholder: "image/*", description: "Comma-separated types (.pdf, image/*). Checked on the server too." } },
          multiple: { element: SWITCH },
          private: {
            element: SWITCH,
            data: {
              label: "Private",
              description: "Files are stored privately and only users who may view this record can open them (e.g. résumés, IDs). Upload only.",
            },
          },
        }
      }
  ]];
}

export default FileInput;