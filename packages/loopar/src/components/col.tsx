import { Droppable } from "@droppable";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import { useRowContext } from "./row/RowContext";

export default function Col(props?) {
  const designer = useDesigner();
  const row = useRowContext();

  return (
    <Droppable
      {...props}
      class={cn(
        (!designer.designerMode || !designer.designing) && row.colPadding,
        props.class,
        props.data?.class
      )}
    />
  );
}

Col.dontHaveMetaElements = ["label", "text"];
