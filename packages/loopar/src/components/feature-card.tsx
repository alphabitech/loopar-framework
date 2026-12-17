import { Match, Show, Switch } from "solid-js";
import {cn} from "@cn/lib/utils";
import Icon from "@icon";
import { rootProps } from "./base/root-props.ts";

const overlayMap = {
  none: "bg-black/0",
  light: "bg-black/10 dark:bg-black/20",
  medium: "bg-black/20 dark:bg-black/40",
  strong: "bg-black/40 dark:bg-black/60"
};

const alignMap = {
  start: "text-left items-start",
  center: "text-center items-center",
  end: "text-right items-end"
};

const iconOpacityMap = {
  "10": "text-primary/10",  "subtle":  "text-primary/10",
  "20": "text-primary/20",  "soft":    "text-primary/20",
  "30": "text-primary/30",  "medium":  "text-primary/30",
  "40": "text-primary/40",  "visible": "text-primary/40",
  "50": "text-primary/50",  "strong":  "text-primary/50"
};

const iconHoverOpacityMap = {
  "10": "group-hover:text-primary/20",  "subtle":  "group-hover:text-primary/20",
  "20": "group-hover:text-primary/30",  "soft":    "group-hover:text-primary/30",
  "30": "group-hover:text-primary/40",  "medium":  "group-hover:text-primary/40",
  "40": "group-hover:text-primary/50",  "visible": "group-hover:text-primary/50",
  "50": "group-hover:text-primary/60",  "strong":  "group-hover:text-primary/60"
};

const iconSizeMap = {
  "64": "w-16 h-16", "sm": "w-16 h-16",
  "80": "w-20 h-20", "md": "w-20 h-20",
  "96": "w-24 h-24", "lg": "w-24 h-24",
  "128": "w-32 h-32", "xl": "w-32 h-32",
  "full": "w-full h-full p-8",
};

// Fallbacks mirror the metaFields default_value declarations — metaFields is
// the source of truth (hydrated centrally by applyMetaDefaults); these only
// guard direct/legacy renders.
const DEFAULTS = {
  align: "start",
  image_height: "h-64",
  overlay_intensity: "medium",
  hover_effect: true,
  content_position: "outside",
  icon: "BadgeCheck",
  icon_size: "lg",
  icon_opacity: "soft",
  icon_position: "top",
  variant: "default",
};

export default function FeatureCard(props?) {
  const d = (): Record<string, any> => ({ ...DEFAULTS, ...Object.fromEntries(Object.entries(props.data || {}).filter(([, v]) => v !== undefined)) });

  const backgroundImage = () => props.style?.["background-image"];
  const restStyle = () => {
    const { "background-image": _bg, ...rest } = props.style || {};
    return rest;
  };
  const hasImage = () => !!backgroundImage();
  const hasIcon = () => !!d().icon && !hasImage();

  const variantStyles = () => ({
    default: {
      wrapper: "rounded-xl bg-card border hover:border-primary/50 hover:shadow-lg hover:shadow-black/10 dark:hover:shadow-black/30",
      imageBox: hasImage() ? "m-4" : "",
      contentWrap: "p-6 bg-card",
      titleClass: "text-lg font-semibold text-foreground",
      textClass: "text-muted-foreground text-sm leading-relaxed",
      bottomGradient: true
    },
    elevated: {
      wrapper: "rounded-2xl bg-card border-2 border-border/70 shadow-md hover:-translate-y-1 hover:shadow-2xl hover:shadow-primary/10 hover:border-primary/40 dark:hover:shadow-black/40",
      imageBox: hasImage() ? "rounded-t-2xl" : "",
      contentWrap: "p-6 bg-card rounded-b-2xl",
      titleClass: "text-xl font-bold text-foreground tracking-tight",
      textClass: "text-muted-foreground text-sm leading-relaxed",
      bottomGradient: false
    }
  });
  const v = () => variantStyles()[d().variant] || variantStyles().default;

  // Content laid over the image always sits on the dark overlay/gradient, so it
  // must use light text regardless of the theme.
  const onImage = () => d().content_position === "overlay" && hasImage();

  const Content = () => (
    <div class={cn("flex flex-col gap-2", alignMap[d().align])}>
      <h3 class={cn(v().titleClass, onImage() && "!text-white drop-shadow-sm")}>{d().title}</h3>
      <p class={cn(v().textClass, onImage() && "!text-white/85")}>{d().text}</p>
    </div>
  );

  // "plain": no card — a small icon badge over the title and text, for
  // feature lists and service highlights.
  const Plain = () => {
    // "inline": the badge sits beside the title, centered on it; the text runs
    // full width below. With align "end" the badge goes right.
    const inline = () => d().icon_position === "inline";
    // "wrap": a drop cap — the badge floats inside the title, sized to about two
    // title lines. Centered text can't wrap a float; it falls back to "top".
    const wrap = () => d().icon_position === "wrap" && d().align !== "center";
    const badge = () => (wrap()
      ? { sm: "size-10 md:size-12", md: "size-12 md:size-14", lg: "size-14 md:size-16", xl: "size-16 md:size-20" }
      : inline()
      ? { sm: "size-8", md: "size-10", lg: "size-12", xl: "size-16" }
      : { sm: "size-8", md: "size-12", lg: "size-16", xl: "size-24" }
    )[d().icon_size] || (wrap() ? "size-12 md:size-14" : inline() ? "size-12" : "size-16");
    const IconBadge = () => (
      <Show when={d().icon}>
        <span class={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-primary p-2.5 text-primary-foreground",
          badge(),
          wrap() && (d().align === "end" ? "float-right ml-3 mt-0.5" : "float-left mr-3 mt-0.5")
        )}>
          <Icon data={{ icon: d().icon }} class="h-full w-full" />
        </span>
      </Show>
    );
    const heading = () => <h3 class="text-xl font-bold text-foreground md:text-2xl">{d().title}</h3>;
    return (
      <div {...rootProps(props)} style={restStyle()} class={cn("flex flex-col gap-3 py-3", alignMap[d().align], props.class)}>
        <Switch fallback={<><IconBadge />{heading()}</>}>
          <Match when={wrap()}>
            <h3 class="flow-root self-stretch text-xl font-bold text-foreground md:text-2xl">
              <IconBadge />
              {d().title}
            </h3>
          </Match>
          <Match when={inline()}>
            <div class={cn("flex items-center gap-4", d().align === "end" && "flex-row-reverse")}>
              <IconBadge />
              {heading()}
            </div>
          </Match>
        </Switch>
        <Show when={d().text}><p class="text-pretty text-muted-foreground">{d().text}</p></Show>
      </div>
    );
  };

  return (
    <Show when={d().variant !== "plain"} fallback={<Plain />}>
      {/* only:h-full — fills a stretched column (equal-height cards in a row) only
          when it is the column's sole content. */}
      <div {...rootProps(props)} style={restStyle()} class={cn("group relative overflow-hidden only:h-full transition-all duration-300", v().wrapper, props.class)}>
        <div
          class={cn(
            "relative overflow-hidden",
            d().image_height,
            hasImage() && "bg-cover bg-center",
            hasImage() && v().imageBox,
            hasIcon() && "bg-muted/30",
            hasIcon() && v().imageBox,
            d().hover_effect && hasImage() && "transition-transform duration-500 group-hover:scale-105"
          )}
          style={hasImage() ? props.style : undefined}
        >
          <Show when={hasIcon()}>
            <div class="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary/5 via-transparent to-primary/10">
              <Icon
                data={{ icon: d().icon }}
                class={cn(
                  iconSizeMap[d().icon_size] || iconSizeMap["96"],
                  iconOpacityMap[d().icon_opacity],
                  "transition-all duration-500",
                  d().hover_effect && "group-hover:scale-110",
                  d().hover_effect && iconHoverOpacityMap[d().icon_opacity]
                )}
              />
            </div>
          </Show>

          <Show when={hasImage()}>
            <div class={cn("absolute inset-0", overlayMap[d().overlay_intensity])} />
          </Show>

          <Show when={v().bottomGradient || onImage()}>
            <div class={cn(
              "absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t to-transparent",
              d().content_position === "outside" ? "from-card" : "from-black/80"
            )} />
          </Show>

          <Show when={d().content_position === "overlay"}>
            <div class="absolute bottom-0 left-0 right-0 p-6 text-white"><Content /></div>
          </Show>
        </div>

        <Show when={d().content_position === "outside"}>
          <div class={v().contentWrap}><Content /></div>
        </Show>
      </div>
    </Show>
  );
}

FeatureCard.metaFields = () => {
  return [{
    group: "custom",
    elements: {
      variant: {
        element: SELECT,
        data: {
          label: "Card Variant",
          description: "Visual style. Default keeps existing look. Elevated adds baseline shadow, lift on hover, edge-to-edge image, larger title. Plain: no card, small icon badge over title and text.",
          options: [
            { value: "default", label: "Default" },
            { value: "elevated", label: "Elevated" },
            { value: "plain", label: "Plain (icon + text)" }
          ],
          default_value: "default"
        }
      },
      icon: {
        element: ICON_INPUT,
        data: {
          label: "Icon",
          description: "Lucide icon name (e.g., Network, Database, Zap)",
          default_value: "BadgeCheck"
        }
      },
      icon_position: {
        element: SELECT,
        data: {
          label: "Icon Position",
          description: "Plain variant only. Top: badge above the title. Inline: badge beside the title (on its side of Text Align), text full width below. Wrap: the title flows around the badge like a drop cap (not with centered text).",
          options: [
            { value: "top",    label: "Top" },
            { value: "inline", label: "Inline with title" },
            { value: "wrap",   label: "Wrap (drop cap)" }
          ],
          default_value: "top"
        }
      },
      icon_size: {
        element: SELECT,
        data: {
          label: "Icon Size",
          description: "Use semantic sizes. 'Fill' makes the icon expand to the parent container.",
          options: [
            { value: "sm",   label: "Small" },
            { value: "md",   label: "Medium" },
            { value: "lg",   label: "Large" },
            { value: "xl",   label: "Extra Large" },
            { value: "full", label: "Fill Container" }
          ],
          default_value: "lg"
        }
      },
      icon_opacity: {
        element: SELECT,
        data: {
          label: "Icon Opacity",
          options: [
            { value: "subtle",  label: "Very Subtle" },
            { value: "soft",    label: "Subtle" },
            { value: "medium",  label: "Medium" },
            { value: "visible", label: "Visible" },
            { value: "strong",  label: "Strong" }
          ],
          default_value: "soft"
        }
      },
      align: {
        element: SELECT,
        data: {
          label: "Text Align",
          options: [
            { value: "start",  label: "Start" },
            { value: "center", label: "Center" },
            { value: "end",    label: "End" }
          ],
          default_value: "start"
        }
      },
      image_height: {
        element: SELECT,
        data: {
          label: "Image / Icon Box Height",
          options: [
            { value: "h-32", label: "Small" },
            { value: "h-48", label: "Medium" },
            { value: "h-64", label: "Large" },
            { value: "h-80", label: "XLarge" },
            { value: "h-96", label: "Full" }
          ],
          default_value: "h-64"
        }
      },
      overlay_intensity: {
        element: SELECT,
        data: {
          label: "Overlay Intensity",
          options: [
            { value: "none",   label: "None" },
            { value: "light",  label: "Light" },
            { value: "medium", label: "Medium" },
            { value: "strong", label: "Strong" }
          ],
          default_value: "medium"
        }
      },
      content_position: {
        element: SELECT,
        data: {
          label: "Content Position",
          options: [
            { value: "outside", label: "Outside (Footer)" },
            { value: "overlay", label: "Overlay (On Image)" }
          ],
          default_value: "outside"
        }
      },
      hover_effect: {
        element: SWITCH,
        data: {
          label: "Hover Zoom Effect",
          default_value: true
        }
      }
    }
  }];
};