import React from "react";
import { useRef, useEffect } from "react";
import { __META_COMPONENTS__ } from "@loopar/components-loader";
import { cn } from "@cn/lib/utils";
import loopar from "loopar";
import PureHTMLBlock from "@pure-html-block";
import { sanitizeAttributes } from "@global/custom-attributes";
const Animations = loopar.animation.animations();

const VISIBLE_ON = {
  mobile: "contents md:hidden",
  desktop: "hidden md:contents",
};

/** `from` of an animation (loopar/animation.ts) → the variables reveal.css reads. */
const revealVars = (from: Record<string, any> = {}) => {
  const vars: Record<string, any> = {};
  if (from.o !== undefined) vars["--lp-o"] = from.o;
  if (from.x) vars["--lp-x"] = from.x;
  if (from.y) vars["--lp-y"] = from.y;
  if (from.s !== undefined) vars["--lp-s"] = from.s;
  if (from.rx) vars["--lp-rx"] = from.rx;
  return vars;
};

/*
 * Entrance animation of a page element, in CSS (reveal.css):
 *  - Server HTML and the first client render are the same (no state in the
 *    class): the element carries `lp-reveal` and its keyframes play as soon
 *    as it is painted — before any JS, so the hero shows at first paint.
 *  - After hydration, an element that is off screen is set back to its
 *    starting point (data-reveal="hidden", unseen) and transitions in when
 *    it scrolls into view (data-reveal="shown"), as before. The attribute is
 *    set on the DOM node, not through props: no re-render, works for any
 *    element that forwards its ref, and stays out of hydration.
 */
export const MetaRender = ({ meta, metaProps, Comp, docRef, parent, data, threshold = 0.1 }: Record<string, any>) => {
  const animation = data.animation ? Animations[data.animation] : null;
  const elementRef = useRef(null);

  useEffect(() => {
    const el = elementRef.current;
    if (!animation || !el?.setAttribute || typeof IntersectionObserver === "undefined") return;
    let first = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (first) {
          first = false;
          // On screen at load: its keyframes already ran, leave it.
          if (entry.isIntersecting) return observer.disconnect();
          return el.setAttribute("data-reveal", "hidden");
        }
        el.setAttribute("data-reveal", entry.isIntersecting ? "shown" : "hidden");
      },
      { threshold }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [!!animation]);

  let className = metaProps.className;
  let style: Record<string, any> = metaProps.style || {};

  if (animation) {
    className = cn(className, "lp-reveal", data.class);
    style = {
      ...style || {},
      ...revealVars(animation.from),
      "--lp-delay": `${Number(data?.animation_delay) || 0}ms`,
      "--lp-dur": `${Number(data?.animation_duration) || 700}ms`,
    };
  }

  // Custom attributes (data-*, aria-*…) travel as top-level props; every
  // element forwards them to its root through rootProps().
  const attributes = sanitizeAttributes(data.attributes);

  if (meta.element === MARKDOWN) {
    return <PureHTMLBlock
      element={meta}
      {...loopar.utils.renderizableProps(metaProps)}
      {...attributes}
      data={data}
      className={className}
      style={style}
    />
  }

  if (!Comp) return null;

  // `contents` keeps the wrapper out of the layout (grids, flex rows); the
  // breakpoint class only toggles it between contents and none.
  const VisibilityWrapper = VISIBLE_ON[data.visible_on] ? "div" : React.Fragment;
  const visibilityProps = VISIBLE_ON[data.visible_on] ? { className: VISIBLE_ON[data.visible_on] } : {};

  return (
    <VisibilityWrapper {...visibilityProps}>
    <Comp
      {...metaProps}
      {...attributes}
      className={className}
      style={style}
      value={data.value}
      ref={ref => {
        if (ref) {
          elementRef.current = ref;
        }
        docRef?.fields?.registerRef(data.name, ref);
        if (parent && parent !== docRef) parent.fields?.registerRef(data.name, ref);
      }}
    />
    </VisibilityWrapper>
  );
}
