import { createMemo } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import { Designer } from "./designer/base-designer";
import { useDesigner } from "@context/designer-context";
import { utils } from "@global";

/**
 * A `designer` field: the layout it holds (JSON) edited with the designer.
 * `field.value` can be "" / null when the designer element is itself nested
 * inside a structure being designed (e.g. the "Form Builder" record).
 */
export default function MetaDesigner(props?) {
  const { renderInput, data } = useBaseInput(props);
  const designer = useDesigner();
  const node = () => props.node || data.key;

  return renderInput((field) => {
    const metaComponents = createMemo(() => utils.JSONparse(field.value, []));
    return (
      <Designer
        node={designer.designerMode ? node() + "_designer" : node()}
        metaComponents={metaComponents()}
        data={{ ...data }}
        onChange={(value) => field.onChange(value)}
      />
    );
  });
}

MetaDesigner.metaFields = () => BaseInput.metaFields();
