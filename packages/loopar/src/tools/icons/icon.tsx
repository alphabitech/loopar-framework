import { omit } from "solid-js";
import type { JSX } from "@solidjs/web";

/** lucide's icon data: `[tag, attributes]` pairs of the SVG's children. */
export type IconNode = [string, Record<string, string | number>][];

export interface IconProps extends Omit<JSX.SvgSVGAttributes<SVGSVGElement>, "stroke-width"> {
  size?: number | string;
  color?: string;
  strokeWidth?: number | string;
  /** Keep the stroke at `strokeWidth` px whatever the size. */
  absoluteStrokeWidth?: boolean;
}

export type IconComponent = ((props: IconProps) => JSX.Element) & { displayName?: string };

const escape = (v: unknown) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const markup = (node: IconNode) =>
  node.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${escape(v)}"`).join(" ")}/>`).join("");

const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z])([A-Z][a-z])/g, "$1-$2").toLowerCase();

/**
 * A Solid icon component from lucide's data. Same props as lucide's
 * component packages: `size`, `color`, `strokeWidth`, `absoluteStrokeWidth`,
 * `class`, plus any SVG attribute.
 */
export function icon(name: string, node: IconNode): IconComponent {
  const inner = markup(node);
  const base = `lucide lucide-${kebab(name)}`;
  const Icon: IconComponent = (props) => {
    const size = () => props.size ?? 24;
    const stroke = () => {
      const w = Number(props.strokeWidth ?? 2);
      return props.absoluteStrokeWidth ? (w * 24) / Number(size()) : w;
    };
    const rest = omit(props, "size", "color", "strokeWidth", "absoluteStrokeWidth", "class");
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size()}
        height={size()}
        viewBox="0 0 24 24"
        fill="none"
        stroke={props.color ?? "currentColor"}
        stroke-width={stroke()}
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden={props["aria-label"] ? undefined : "true"}
        {...rest}
        class={props.class ? `${base} ${props.class}` : base}
        innerHTML={inner}
      />
    );
  };
  Icon.displayName = name;
  return Icon;
}
