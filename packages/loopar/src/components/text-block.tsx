import Preassembled from "@preassembled";
import { createUniqueId } from "solid-js";

export default function TextBlock(props?) {
  const id = createUniqueId();
  const defaultElements = [
    {
      element: "heading",
      data: {
        level: "h3",
        size: "2xl",
        class: "font-bold text-2xl mb-2",
        text: "Text Block",
        name: id + "-title"
      }
    },
    {
      element: "paragraph",
      data: {
        class: "text-muted font-size-lg mb-4",
        text: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer posuere erat a ante.",
        name: id + "-paragraph"
      },
    },
  ];

  return (
    <Preassembled
      {...props}
      defaultElements={defaultElements}
    />
  );
}
