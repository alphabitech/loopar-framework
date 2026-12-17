import BaseInput, { useBaseInput } from "./input/base-input.tsx";
import Connection from "@connection";
import { DynamicIcon } from "@icon";
import { __ } from "@global/i18n";

export { DynamicIcon };

export default function IconInput(props?) {
  const { renderInput, data = { label: "Icon", name: "icon", value: "" } } = useBaseInput(props);

  return renderInput((field) => (
      <Connection
        data={{
          ...data,
          options: "Icon Manager",
          // A function: the label is built where the description renders (an element
          // made here would carry another hydration key than the server's).
          description: () => <label>{__("Powered by")} <a class="text-blue-600 visited:text-purple-600" href="https://lucide.dev/icons/" target="_blank">{__("Lucide")}</a> & <a class="text-blue-600 visited:text-purple-600" href="https://simpleicons.org/" target="_blank">{__("Simple Icons")}</a></label>,
        }}
        value={field.value}
        onChange={field.onChange}
        renderOption={(option) => (
          <div class="flex align-middle">
            <DynamicIcon icon={option} class="w-7 h-7" />
            <div class="pl-2 my-1">{option.label || option.value}</div>
          </div>
        )}
        dontHaveLabel={props.dontHaveLabel}
        simpleInput={props.simpleInput}
      />
  ));
}

IconInput.metaFields = () => BaseInput.metaFields();
