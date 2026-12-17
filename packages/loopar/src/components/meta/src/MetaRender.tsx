import { onSettled, Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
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
 *    it scrolls into view (data-reveal="shown"). The attribute is set on
 *    the DOM node: works for any element that forwards its ref, and stays
 *    out of hydration.
 */
export const MetaRender = (props: Record<string, any>) => {
  const animation = () => (props.data.animation ? Animations[props.data.animation] : null);
  let element: any = null;

  onSettled(() => {
    const el = element;
    if (!animation() || !el?.setAttribute || typeof IntersectionObserver === "undefined") return;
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
      { threshold: props.threshold ?? 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  });

  const className = () => (animation() ? cn(props.metaProps.class, "lp-reveal", props.data.class) : props.metaProps.class);

  const style = () => {
    const base: Record<string, any> = props.metaProps.style || {};
    const a = animation();
    if (!a) return base;
    return {
      ...base,
      ...revealVars(a.from),
      "--lp-delay": `${Number(props.data?.animation_delay) || 0}ms`,
      "--lp-dur": `${Number(props.data?.animation_duration) || 700}ms`,
    };
  };

  // Custom attributes (data-*, aria-*…) travel as top-level props; every
  // element forwards them to its root through rootProps().
  const attributes = () => sanitizeAttributes(props.data.attributes);

  const ref = (el: any) => {
    if (el) element = el;
    props.docRef?.fields?.registerRef(props.data.name, el);
    if (props.parent && props.parent !== props.docRef) props.parent.fields?.registerRef(props.data.name, el);
  };

  const visibility = () => VISIBLE_ON[props.data.visible_on];

  const rendered = () => (
    <Dynamic
      component={props.Comp}
      {...props.metaProps}
      {...attributes()}
      class={className()}
      style={style()}
      value={props.data.value}
      ref={ref}
    />
  );

  return (
    <Show
      when={props.meta.element !== MARKDOWN}
      fallback={
        <PureHTMLBlock
          element={props.meta}
          {...loopar.utils.renderizableProps(props.metaProps)}
          {...attributes()}
          data={props.data}
          class={className()}
          style={style()}
        />
      }
    >
      <Show when={props.Comp}>
        {/* `contents` keeps the wrapper out of the layout (grids, flex rows); the
            breakpoint class only toggles it between contents and none. */}
        <Show when={visibility()} fallback={rendered()}>
          <div class={visibility()}>{rendered()}</div>
        </Show>
      </Show>
    </Show>
  );
};
