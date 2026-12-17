import { omit } from "solid-js";
import BaseText from "@base-text";
import { useDesigner } from "@context/designer-context";
import { useComponentDefaults } from "./base/ComponentDefaults.tsx";
import { cn } from "@cn/lib/utils";
import { rootProps } from "./base/root-props.ts";

const ALIGN = { left: "text-left", center: "text-center", right: "text-right", justify: "text-justify" };
const SIZE = { sm: "text-sm", md: "text-base", lg: "text-lg", xl: "text-xl" };

/** Body text. Inline-editable in the designer; `size` and `text_align` style it. */
export function Paragraph(props: Record<string, any>) {
  return (
    <p
      {...omit(props, "class", "style", "size", "align", "editable", "onEdit", "children")}
      class={cn(props.editable && "cursor-text", "mb-4 text-pretty text-foreground/80", SIZE[props.size] || SIZE.md, ALIGN[props.align] || "", props.class)}
      style={props.style}
      contenteditable={props.editable ? true : undefined}
      onBlur={(e) => { if (props.editable) props.onEdit?.((e.target as HTMLElement).innerText); }}
    >
      {props.children}
    </p>
  );
}

export default function MetaParagraph(props?) {
  const designer = useDesigner();
  const defaults = useComponentDefaults(props);
  const text = BaseText(props);
  const editing = () => designer.designerMode && designer.designing;

  return (
    <Paragraph
      {...rootProps(props)}
      size={defaults.data.size}
      align={defaults.data.text_align}
      editable={editing()}
      onEdit={(value) => defaults.set("text", value)}
      style={editing() ? { ...(props.style || {}), "max-height": "6em", overflow: "auto" } : props.style}
    >
      {text.getText()}
    </Paragraph>
  );
}

MetaParagraph.metaFields = () => [
  {
    group: "custom",
    elements: {
      size: {
        element: SELECT,
        data: {
          label: "Size",
          options: [{ value: "sm", label: "Small" }, { value: "md", label: "Medium" }, { value: "lg", label: "Large" }, { value: "xl", label: "Extra Large" }],
          selected: "md",
        },
      },
    },
  },
];
