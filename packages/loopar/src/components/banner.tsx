import { PreassembledContextProvider, usePreassembledContext } from "@preassembled";
import { cn } from "@cn/lib/utils";
import { Droppable } from "@droppable";
import { loopar } from "loopar";
import { createEffect, createSignal, omit, onSettled, Show } from "solid-js";
import { useDesigner } from "@context/designer-context";

/** The banner's background (image/color), with its entrance animation. */
const Cover = (props?) => {
  const designer = useDesigner();
  const [isVisible, setIsVisible] = createSignal(!!designer.designing);
  let element: HTMLDivElement;
  const animation = (): Record<string, any> => loopar.animation.getAnimation(props.animation) || {};

  onSettled(() => {
    if (designer.designing || !element) return;
    const observer = new IntersectionObserver(([entry]) => setIsVisible(entry.isIntersecting), { threshold: 0.1 });
    observer.observe(element);
    return () => observer.disconnect();
  });

  return (
    <div
      {...omit(props, "class", "animation")}
      class={cn(props.class, isVisible() ? animation().visible : animation().initial)}
      ref={element}
    />
  );
};

/** The banner's content, revealed (or crossfaded, in a carousel) as its slide becomes active. */
const Content = (props?) => {
  const designer = useDesigner();
  const contentAnimation = () => props.contentAnimation ?? "reveal";
  const isActive = () => props.isActive ?? true;
  const crossfade = () => contentAnimation() === "fade" || contentAnimation() === "inherit";
  const [isVisible, setIsVisible] = createSignal(
    !!(designer.designing || contentAnimation() === "static" || (crossfade() && props.isPrevSlide))
  );

  createEffect(
    () => ({ active: isActive(), designing: designer.designing, mode: contentAnimation(), fade: crossfade(), prev: props.isPrevSlide }),
    ({ active, designing, mode, fade, prev }) => {
      if (designing || mode === "static") return;
      let timeout;
      if (fade) timeout = setTimeout(() => setIsVisible(!prev), 30);
      else if (active) timeout = setTimeout(() => setIsVisible(true), 1000);
      else setIsVisible(false);
      return () => clearTimeout(timeout);
    },
  );

  const animationClassName = () => {
    const inheritAnim = contentAnimation() === "inherit" ? (loopar.animation.getAnimation(props.animation) || {}) : null;
    const hasInherit = !!(inheritAnim && (inheritAnim.visible || inheritAnim.initial));
    if (hasInherit) {
      return cn(
        "transition-all ease-in-out",
        props.isPrevSlide ? "duration-700" : "duration-500",
        props.haveCarousel && (isVisible() ? inheritAnim.visible : inheritAnim.initial)
      );
    }
    if (crossfade()) {
      return cn(
        "transition-opacity ease-out",
        props.isPrevSlide ? "duration-700" : "duration-300",
        props.haveCarousel && (isVisible() ? "opacity-100" : "opacity-0")
      );
    }
    if (contentAnimation() !== "static") {
      return cn(
        "transition-all duration-700 ease-out",
        props.haveCarousel && (isVisible() ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4")
      );
    }
    return "";
  };
  const skipAnimation = () => designer.designing || contentAnimation() === "static";
  const droppable = () => omit(props, "class", "wrapperClassName", "contentAnimation", "isActive", "isPrevSlide", "animation", "haveCarousel", "textBackground", "textBackgroundClass", "animationDuration");

  return (
    <div class={cn(props.wrapperClassName, skipAnimation() ? '' : animationClassName())}>
      <Show
        when={props.textBackground}
        fallback={<Droppable {...droppable()} class={cn("h-full w-full flex flex-col gap-4", props.class)} />}
      >
        <div class={cn("flex h-full w-full p-4 md:p-8", props.class)}>
          <Droppable
            {...droppable()}
            class={cn("flex flex-col gap-4 w-full max-w-3xl bg-card/50 rounded-2xl p-6 md:p-10 shadow-lg", props.textBackgroundClass)}
          />
        </div>
      </Show>
    </div>
  );
};

const ALIGNMENT = {
  center: "justify-center items-center",
  start: "justify-start items-start",
  end: "justify-end items-end",
};

function Banner() {
  const ctx = usePreassembledContext();
  const props = ctx.props;
  const data = (): Record<string, any> => props.data || {};
  const designer = useDesigner();

  const isPrevSlide = () => loopar.utils.trueValue(data().is_prev_slide);
  const contentAnimation = () =>
    data().content_animation || (loopar.utils.trueValue(data().static_content) ? "fade" : "reveal");

  const joinedAnim = () =>
    contentAnimation() === "inherit" && props.haveCarousel ? (loopar.animation.getAnimation(data().animation) || {}) : null;
  const hasJoined = () => {
    const anim = joinedAnim();
    return !!(anim && (anim.visible || anim.initial)) && !designer.designerMode;
  };
  const [joinedVisible, setJoinedVisible] = createSignal(isPrevSlide());
  createEffect(
    () => ({ joined: hasJoined(), prev: isPrevSlide() }),
    ({ joined, prev }) => {
      if (!joined) return;
      const t = setTimeout(() => setJoinedVisible(!prev), 30);
      return () => clearTimeout(t);
    },
  );

  return (
    <div class={cn(
      String(props.class || "").split("transition-all")[0],
      "p-0 relative",
      data().full_height && !designer.designerMode && "h-[calc(100vh-var(--spacing-web-header-height))] max-h-[calc(100vh-var(--spacing-web-header-height))]",
      hasJoined() && cn(
        "transition-all ease-in-out",
        isPrevSlide() ? "duration-700" : "duration-500",
        joinedVisible() ? joinedAnim().visible : joinedAnim().initial
      ),
    )}>
      {/* Clips the cover: an animation that moves it must not overflow the banner.
          background_class goes here, not on Cover: the Cover's animation
          classes (scale/translate) would merge away a transform like -scale-x-100. */}
      <div class={cn("absolute inset-0 z-0 overflow-hidden", data().background_class)}>
        <Cover
          class="h-full w-full transform transition-all ease-in-out absolute inset-0 z-0"
          style={props.style}
          animation={hasJoined() ? undefined : data().animation}
        />
      </div>
      <Content
        elements={props.elements}
        // "relative" is required for z-10 to apply: a static element's
        // background paints BELOW positioned elements (the absolute Cover).
        wrapperClassName="relative inset-0 z-10 h-full w-full"
        class={cn(ALIGNMENT[data().align || "center"], data().class)}
        isActive={data().isActive !== false}
        animationDuration={parseFloat(data().animation_duration) || 0.7}
        haveCarousel={props.haveCarousel}
        textBackground={loopar.utils.trueValue(data().text_background)}
        textBackgroundClass={data().text_background_class}
        contentAnimation={hasJoined() ? "static" : contentAnimation()}
        isPrevSlide={isPrevSlide()}
        animation={data().animation}
      />
    </div>
  );
}

export default function MetaBanner(props?){
  const data = props.data;
  // The default children an empty banner gets while designing (read once: they are a seed).
  const defaultElements = [
    {
      element: "heading",
      node: props.node + "title",
      data: {
        text: data?.label || "Banner Title...",
        level: "h2",
        size: "display",
        text_align: "center",
      },
    },
    {
      element: "heading",
      node: props.node + "subtitle",
      data: {
        level: "h3",
        size: "xl",
        text: data?.text || "Subtitle...",
        text_align: "center",
      },
    },
  ];

  return (
    <PreassembledContextProvider {...props} defaultElements={defaultElements}>
      <Banner/>
    </PreassembledContextProvider>
  )
}


MetaBanner.metaFields =()=>{
  return [{
    group: "custom",
    elements: {
      align: {
        element: SELECT,
        data: {
          options: ["center", "start", "end"],
        }
      },
      full_height: {
        element: SWITCH,
        data: {
          description:
            "If enabled the slider will have the height of the screen.",
        },
      },
      text_background: {
        element: SWITCH,
        data: {
          label: "Text Background",
          description:
            "Render this banner's content inside a translucent themed panel so text stays readable over the background image. Overridden to ON when the parent carousel enables Text Background.",
        },
      },
      text_background_class: {
        element: INPUT,
        data: {
          label: "Text Background Class",
          description:
            "Optional Tailwind classes merged over the panel defaults (bg-card/50 backdrop-blur-sm rounded-2xl ...). E.g. 'bg-black/30' or 'bg-card/80 backdrop-blur-md'.",
        },
      },
    }
  }];
}