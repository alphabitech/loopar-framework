import { Droppable } from "@droppable";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import {useRowContext} from "./row/RowContext"

export default function Col(props?) {
  const { designerMode, designing } = useDesigner();
  const { colPadding } = useRowContext();
  const data: Record<string, any> = props.data || {};

  const className = cn(
    (!designerMode || !designing) && colPadding, 
    props.className,
     data?.class
  );
  return (
    <Droppable
      {...props}
      className={className}
    />
  );
}

Col.dontHaveMetaElements = ["label", "text"];
