import { Dynamic } from "@solidjs/web";
import { ChevronLeftIcon, ChevronRightIcon } from "@@tools/icons";

/**
 * Navigation arrow shared by slides/gallery/lightbox. `variant` tweaks
 * sizing and hover behavior: gallery uses compact, always-positioned
 * arrows; slides uses big overlay arrows hidden on mobile.
 */
export default function ArrowButton(props: { direction: "left" | "right"; onClick?: () => void; hovered?: boolean; variant?: string }) {
  const isLeft = () => props.direction === "left";
  const isGallery = () => props.variant === "gallery";

  const sizeCls = () => (isGallery() ? "w-9 h-9 md:w-10 md:h-10" : "h-10 w-10 md:h-14 md:w-14 lg:h-16 lg:w-16 xl:h-20 xl:w-20");
  const iconCls = () => (isGallery() ? "w-5 h-5" : "w-5 h-5 md:w-7 md:h-7 lg:w-8 lg:h-8 xl:w-10 xl:h-10");
  const sideCls = () => (isGallery()
    ? (isLeft() ? "left-2" : "right-2")
    : (isLeft() ? "left-2 md:left-4 lg:left-6" : "right-2 md:right-4 lg:right-6"));
  const hoverCls = () => (isGallery()
    ? (props.hovered ? "opacity-100" : "opacity-0")
    : (props.hovered ? "opacity-100 scale-100" : "opacity-0 md:opacity-60 scale-95"));

  return (
    <button
      type="button"
      class={[
        "absolute top-1/2 z-20 -translate-y-1/2",
        sideCls(),
        isGallery() ? "inline-flex" : "hidden md:inline-flex",
        "items-center justify-center rounded-full bg-background/70 text-foreground/80 backdrop-blur",
        "transition-all duration-200 hover:bg-background hover:text-foreground",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
        sizeCls(),
        hoverCls(),
        isGallery() ? "" : "hover:scale-110",
      ].join(" ")}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); props.onClick?.(); }}
      aria-label={isLeft() ? "Previous slide" : "Next slide"}
    >
      <Dynamic component={isLeft() ? ChevronLeftIcon : ChevronRightIcon} class={iconCls()} />
    </button>
  );
}
