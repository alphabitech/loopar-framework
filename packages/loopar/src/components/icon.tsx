import { Show } from "solid-js";
import { useComponentDefaults } from "./base/ComponentDefaults";
import { cn } from "@cn/lib/utils";
import { useDynamicIcon } from "@services/icon-manager";

const isSimpleIcon = (name?) => /^Si[A-Z]/.test(name ?? '');

/**
 * An icon by name (lucide or simple-icons), drawn from its SVG. Simple icons
 * take the brand color on request (`useBrandColor`) or a given one.
 */
export const DynamicIcon = (props: { icon?: { value?: string; formattedValue?: string }; class?: string; useBrandColor?: boolean; brandColor?: string }) => {
  const svgData = useDynamicIcon(() => props.icon);

  const markup = () => {
    const value = props.icon?.value;
    const data = svgData();
    if (!value || !data?.svg) return null;
    const isSimple = data.source === 'simple-icons' || isSimpleIcon(value);
    if (isSimple) {
      const fill = props.brandColor ?? (props.useBrandColor && data.hex ? `#${data.hex}` : 'currentColor');
      return data.svg.replace('<svg ', `<svg class="${props.class || ''} simple-icon" style="fill:${fill};" `);
    }
    return data.svg.replace(/class="[^"]*"/, `class="${props.class || ''} lucide-icon"`);
  };

  return (
    <Show when={markup()} fallback={<div class={props.class} />}>
      <span innerHTML={markup()} />
    </Show>
  );
};

const MetaIcon = (props?) => {
  const defaults = useComponentDefaults(props);
  const data = (): Record<string, any> => props.data || {};

  return (
    <DynamicIcon
      icon={{ value: data().icon }}
      class={cn("p-0", defaults.getSize(), props.class, data().rounded ? "rounded-full" : "rounded-md")}
      useBrandColor={data().useBrandColor ?? false}
    />
  );
};

MetaIcon.displayName = 'MetaIcon';

MetaIcon.metaFields = () => {
  return [{
    group: "form",
    elements: {
      icon: { element: ICON_INPUT },
      rounded: { element: SWITCH },
      useBrandColor: { element: SWITCH },
    }
  }];
};

export default MetaIcon;
