import { useMemo, useCallback, useRef } from "react";
import { isEqual } from "es-toolkit/predicate";
import BaseInput, { useBaseInput } from "@base-input";
import { Designer } from "./designer/base-designer";
import { useDesigner } from "@context/designer-context";
import { utils } from "@global";

function DesignerField({ field, node, data, designerMode }: Record<string, any>) {
  // The JSON this designer last sent to the form. Every edit comes back as
  // `field.value`: parsed again, it was a new tree for the same structure, and
  // the whole designer (canvas and property editor) rendered again 300 ms
  // after each edit. An echo of our own edit keeps the tree we already have.
  const emittedRef = useRef<string | null>(null);
  const treeRef = useRef<any>(null);

  // `field.value` can be "" / null when the designer element is itself nested
  // inside a structure being designed (e.g. editing the "Form Builder" record,
  // whose doc_structure contains a `designer` element) — JSON.parse("") throws
  // "Unexpected end of JSON input" during SSR and the whole page 500s.
  const metaComponents = useMemo(() => {
    if (treeRef.current && field.value === emittedRef.current) return treeRef.current;
    treeRef.current = utils.JSONparse(field.value, []);
    return treeRef.current;
  }, [field.value]);

  // The form's field changes identity with its value: read it through a ref.
  const fieldRef = useRef(field);
  fieldRef.current = field;
  const handleChange = useCallback((value?) => {
    emittedRef.current = value;
    fieldRef.current.onChange(value);
  }, []);

  // The element's data as long as it is the same content.
  const dataRef = useRef(data);
  if (dataRef.current !== data && !isEqual(dataRef.current, data)) dataRef.current = data;
  const stableData = dataRef.current;
  const designerNode = designerMode ? node + "_designer" : node;

  // Same element while nothing it shows changed: the field's re-render (its
  // value came back from the designer) does not render the designer.
  return useMemo(() => (
    <Designer
      node={designerNode}
      metaComponents={metaComponents}
      data={stableData}
      onChange={handleChange}
    />
  ), [designerNode, metaComponents, stableData, handleChange]);
}

export default function MetaDesigner(props?) {
  const { renderInput, data } = useBaseInput(props);
  const { designerMode } = useDesigner();
  const node = props.node || data.key;

  return renderInput((field) => (
    <DesignerField
      field={field}
      node={node}
      data={data}
      designerMode={designerMode}
    />
  ));
}

MetaDesigner.metaFields = () => BaseInput.metaFields();
