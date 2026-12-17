import { merge } from "solid-js";
import { Dynamic } from "@solidjs/web";
import BaseText from "@base-text";
import { useComponentDefaults } from "./base/ComponentDefaults";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import { rootProps } from "./base/root-props.ts";

const LEVELS = ["h1", "h2", "h3", "h4", "h5", "h6"];

/** Visual size, independent from the semantic level. */
const SIZES = {
  display: "text-4xl md:text-6xl lg:leading-[1.1]",
  "5xl": "text-4xl md:text-5xl",
  "4xl": "text-3xl md:text-4xl",
  "3xl": "text-2xl md:text-3xl",
  "2xl": "text-xl md:text-2xl",
  xl: "text-lg md:text-xl",
  lg: "text-base md:text-lg",
  md: "text-base",
  sm: "text-sm",
};

/** Size used when none is chosen: each level has its natural step. */
const LEVEL_SIZE = { h1: "display", h2: "5xl", h3: "4xl", h4: "3xl", h5: "2xl", h6: "xl" };

export default function Heading(props?) {
  const designer = useDesigner();
  const text = BaseText(merge(props, { defaultText: "Heading" }));
  const defaults = useComponentDefaults(props);

  const tag = () => (LEVELS.includes(defaults.data.level) ? defaults.data.level : "h2");
  const size = () => SIZES[defaults.data.size] || SIZES[LEVEL_SIZE[tag()]];

  return (
    <Dynamic
      component={tag()}
      {...rootProps(props)}
      class={cn("font-bold leading-tight tracking-tighter", size(), defaults.getTextAlign(), props.class)}
      style={designer.designing
        ? { ...(props.style || {}), display: "-webkit-box", "-webkit-line-clamp": 5, "-webkit-box-orient": "vertical", overflow: "hidden" }
        : props.style}
    >
      {text.getText()}
    </Dynamic>
  );
}

Heading.metaFields = () => [
  {
    group: "custom",
    elements: {
      level: {
        element: SELECT,
        data: {
          label: "Level",
          description: "Semantic level (SEO/accessibility). Use a single H1 per page.",
          options: LEVELS.map((l) => ({ value: l, label: l.toUpperCase() })),
          selected: "h2",
        },
      },
      size: {
        element: SELECT,
        data: {
          label: "Size",
          description: "Visual size. Empty = the level's default size.",
          options: [
            { value: "", label: "Auto (by level)" },
            ...Object.keys(SIZES).map((s) => ({ value: s, label: s === "display" ? "Display" : s })),
          ],
        },
      },
    },
  },
];
