import {PreassembledContextProvider, usePreassembledContext} from "@preassembled";
import { cn } from "@cn/lib/utils";
import {Droppable} from "@droppable";
import {loopar} from "loopar";
import {useState, useRef, useEffect} from "react";
import { useDesigner } from "@context/designer-context";

/*
 * Background layer. Its entrance plays in CSS (the `lp-reveal` keyframes of
 * reveal.css, from the animation's `from`), like any page element: the server
 * HTML paints it in place and the browser animates it before JS. The old
 * class toggle (initial → visible after hydration + IntersectionObserver)
 * painted it displaced first and made it jump once the page hydrated.
 * Off screen after hydration it goes back to the start (data-reveal) and
 * plays again when scrolled into view, as page elements do.
 */
const Cover = ({ animation: animationName, duration, delay, className, style, ...props }: Record<string, any>) => {
  const { designing } = useDesigner();
  const elementRef = useRef(null);
  const from = !designing ? loopar.animation.getAnimation(animationName)?.from : null;

  useEffect(() => {
    const el = elementRef.current;
    if (!from || !el || typeof IntersectionObserver === "undefined") return;
    let first = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (first) {
        first = false;
        if (entry.isIntersecting) return observer.disconnect();
        return el.setAttribute("data-reveal", "hidden");
      }
      el.setAttribute("data-reveal", entry.isIntersecting ? "shown" : "hidden");
    }, { threshold: 0.1 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [!!from]);

  return (
    <div
      {...props}
      ref={elementRef}
      className={cn(className, from && "lp-reveal")}
      style={from ? {
        ...style,
        ...loopar.animation.revealVars(from),
        "--lp-dur": `${Number(duration) || 700}ms`,
        "--lp-delay": `${Number(delay) || 0}ms`,
      } : style}
    />
  );
}

const Content = (props?) => {
  const { isActive = true, contentAnimation = "reveal", isPrevSlide, animation } = props;
  const {designing} = useDesigner();
  const crossfade = contentAnimation === "fade" || contentAnimation === "inherit";
  const [isVisible, setIsVisible] = useState(
    designing || contentAnimation === "static" || (crossfade && isPrevSlide) || false
  );

  useEffect(() => {
    if(designing || contentAnimation === "static") return;
    let timeout;

    if (crossfade) {
      timeout = setTimeout(() => setIsVisible(!isPrevSlide), 30);
    } else if (isActive) {
      timeout = setTimeout(() => {
        setIsVisible(true);
      }, 1000);
    } else {
      setIsVisible(false);
    }

    return () => clearTimeout(timeout);
  }, [isActive, designing, contentAnimation, crossfade, isPrevSlide]);

  const inheritAnim =
    contentAnimation === "inherit" ? (loopar.animation.getAnimation(animation) || {}) : null;
  const hasInherit = !!(inheritAnim && (inheritAnim.visible || inheritAnim.initial));

  let animationClassName = "";
  if (hasInherit) {
    animationClassName = cn(
      "transition-all ease-in-out",
      isPrevSlide ? "duration-700" : "duration-500",
      props.haveCarousel && (isVisible ? inheritAnim.visible : inheritAnim.initial)
    );
  } else if (crossfade) {
    animationClassName = cn(
      "transition-opacity ease-out",
      isPrevSlide ? "duration-700" : "duration-300",
      props.haveCarousel && (isVisible ? "opacity-100" : "opacity-0")
    );
  } else if (contentAnimation !== "static") {
    animationClassName = cn(
      "transition-all duration-700 ease-out",
      props.haveCarousel && (isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4")
    );
  }
  const skipAnimation = designing || contentAnimation === "static";
  
  if (props.textBackground) {
    return (
      <div
        className={cn(
          props.wrapperClassName,
          skipAnimation ? '' : animationClassName
        )}
      >
        <div className={cn("flex h-full w-full p-4 md:p-8", props.className)}>
          <Droppable
            {...props}
            className={cn(
              "flex flex-col gap-4 w-full max-w-3xl bg-card/50 rounded-2xl p-6 md:p-10 shadow-lg",
              props.textBackgroundClass
            )}
          />
        </div>
      </div>
    )
  }

  return (
    <div
      className={cn(
        props.wrapperClassName,
        skipAnimation ? '' : animationClassName
      )}
    >
      <Droppable
        {...props}
        className={cn("h-full w-full flex flex-col gap-4", props.className,)}
      />
    </div>
  )
}

function Banner() {
  const {props} = usePreassembledContext()
  const data: Record<string, any> = props.data || {};
  const {designerMode} = useDesigner();

  const alignment = {
    center: "justify-center items-center",
    start: "justify-start items-start",
    end: "justify-end items-end",
  }[data?.align || "center"];
  
  const coverClassName = "h-full w-full absolute inset-0 z-0";

  const isActive = data.isActive !== false;
  const animationDuration = (parseFloat(data.animation_duration) || 0.7);
  const textBackground = loopar.utils.trueValue(data.text_background);
  const contentAnimation =
    data.content_animation || (loopar.utils.trueValue(data.static_content) ? "fade" : "reveal");
  const isPrevSlide = loopar.utils.trueValue(data.is_prev_slide);

  const joinedAnim =
    contentAnimation === "inherit" && props.haveCarousel
      ? (loopar.animation.getAnimation(data.animation) || {})
      : null;
  const hasJoined =
    !!(joinedAnim && (joinedAnim.visible || joinedAnim.initial)) && !designerMode;
  const [joinedVisible, setJoinedVisible] = useState(isPrevSlide);
  useEffect(() => {
    if (!hasJoined) return;
    const t = setTimeout(() => setJoinedVisible(!isPrevSlide), 30);
    return () => clearTimeout(t);
  }, [hasJoined, isPrevSlide]);

  
  return (
    <div className={cn(
      props.className.split("transition-all")[0],
      "p-0 relative",
      // A minimum, so content taller than the screen makes the banner grow
      // instead of spilling out; the grid stretches the content to fill it.
      loopar.utils.trueValue(data.full_height) && !designerMode && "grid grid-cols-1 min-h-web-screen",
      hasJoined && cn(
        "transition-all ease-in-out",
        isPrevSlide ? "duration-700" : "duration-500",
        joinedVisible ? joinedAnim.visible : joinedAnim.initial
      ),
    )}>
      {/* Clips the cover: an animation that moves it must not overflow the banner. */}
      {/* background_class goes here, not on Cover: the Cover's animation
          classes (scale/translate) would merge away a transform like -scale-x-100.
          margin 0: the banner's space-y-* gives every child but the last a
          bottom margin, which shortened this absolute layer (image ending
          16px above the banner's bottom). */}
      <div className={cn("absolute inset-0 z-0 overflow-hidden", data.background_class)} style={{ margin: 0 }}>
        <Cover
          className={coverClassName}
          style={props.style}
          animation={hasJoined ? undefined : data.animation}
          duration={data.animation_duration}
          delay={data.animation_delay}
        />
      </div>
      <Content  
        elements={props.elements}
        // "relative" is required for z-10 to apply: a static element's
        // background paints BELOW positioned elements (the absolute Cover),
        // so without it the panel's bg-card only showed when backdrop-blur
        // forced a stacking context.
        wrapperClassName="relative inset-0 z-10 h-full w-full"
        className={cn(alignment, data.class)}
        isActive={isActive}
        animationDuration={animationDuration}
        haveCarousel={props.haveCarousel}
        textBackground={textBackground}
        textBackgroundClass={data.text_background_class}
        contentAnimation={hasJoined ? "static" : contentAnimation}
        isPrevSlide={isPrevSlide}
        animation={data.animation}
      />
    </div>
  )
}

export default function MetaBanner(props?){
  const data = props.data;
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


// `animation` is played by the banner itself (background layer), not by
// MetaRender's reveal of the whole element.
MetaBanner.ownAnimation = true;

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
            "At least the height of the screen, minus the site's header.",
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