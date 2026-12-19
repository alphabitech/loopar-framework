/*
 * Each animation has two shapes:
 *  - `initial`/`visible`: Tailwind classes, for components that toggle them
 *    themselves (banner, carousel).
 *  - `from`: where a page element's entrance starts (opacity, translate,
 *    scale, rotateX). MetaRender turns it into CSS variables for the
 *    `lp-reveal` keyframes (components/meta/src/reveal.css), which run
 *    without JS: an element is painted from the server HTML and animated by
 *    the browser, instead of staying invisible until the page hydrates.
 */
export const reverses = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
  up: "down",
  down: "up",
  in: "out",
  out: "in",
}

export const animations = (notContains?) => {
  const animations = {
    "random": {
      
    },
    "fade-up": {
      from: { o: 0, y: '1rem' },
      initial: "opacity-0 translate-y-4",
      visible: "opacity-100 translate-y-0",
    },
    "fade-down": {
      from: { o: 0, y: '-1rem' },
      initial: "opacity-0 -translate-y-4",
      visible: "opacity-100 translate-y-0",
    },
    "fade-left": {
      from: { o: 0, x: '1rem' },
      initial: "opacity-0 translate-x-4",
      visible: "opacity-100 translate-x-0",
    },
    "fade-right": {
      from: { o: 0, x: '-1rem' },
      initial: "opacity-0 -translate-x-4",
      visible: "opacity-100 translate-x-0",
    },
    "slide-up": {
      from: { o: 0, y: '1rem' },
      initial: "opacity-0 translate-y-4",
      visible: "opacity-100 translate-y-0",
    },
    "slide-down": {
      from: { o: 0, y: '-1rem' },
      initial: "opacity-0 -translate-y-4",
      visible: "opacity-100 translate-y-0",
    },
    "slide-left": {
      from: { o: 0, x: '1rem' },
      initial: "opacity-0 translate-x-4",
      visible: "opacity-100 translate-x-0",
    },
    "slide-right": {
      from: { o: 0, x: '-1rem' },
      initial: "opacity-0 -translate-x-4",
      visible: "opacity-100 translate-x-0",
    },
    // Motion only, no fade: for covers and backgrounds, where a fade would
    // flash whatever is behind them.
    "drift-left": {
      from: { o: 1, x: '2.5rem' },
      initial: "translate-x-10",
      visible: "translate-x-0",
    },
    "drift-right": {
      from: { o: 1, x: '-2.5rem' },
      initial: "-translate-x-10",
      visible: "translate-x-0",
    },
    "zoom-in": {
      from: { o: 0, s: 0.95 },
      initial: "opacity-0 scale-95",
      visible: "opacity-100 scale-100",
    },
    "zoom-out": {
      from: { o: 0, s: 1.05 },
      initial: "opacity-0 scale-105",
      visible: "opacity-100 scale-100",
    },
    "flip-up": {
      from: { o: 0, rx: '90deg' },
      initial: "opacity-0 rotateX-90",
      visible: "opacity-100 rotateX-0",
    },
    "flip-down": {
      from: { o: 0, rx: '-90deg' },
      initial: "opacity-0 rotateX--90",
      visible: "opacity-100 rotateX-0",
    }
  }

  if (notContains) {
    return Object.keys(animations)
      .filter((a) => !a.includes(notContains))
      .reduce<Record<string, any>>((obj, key) => {
        obj[key] = animations[key];
        return obj;
      }, {}); //.map(a => ({value: a, label: animations[a]}));
  }

  return animations;
}

export const reverseAnimation = (animation?) => {
  return !animation
    ? null
    : animation
        .split("-")
        .map((a) => reverses[a] || a)
        .join("-");
}

export const getAnimation = (animation?, notContains?) => {
  if (!animation) return null;
  if (animation === "random") {
    const transitions = Object.keys(animations(notContains)).filter(
      // Motion-only animations are a deliberate choice, never a random pick.
      (animation) => animation !== "random" && !animation.startsWith("drift-")
    );
    return animations()[transitions[Math.floor(Math.random() * transitions.length)]]
  } else {
    return animations()[animation];
  }
}

/** `from` of an animation → the variables reveal.css (`lp-reveal`) reads. */
export const revealVars = (from: Record<string, any> = {}) => {
  const vars: Record<string, any> = {};
  if (from.o !== undefined) vars["--lp-o"] = from.o;
  if (from.x) vars["--lp-x"] = from.x;
  if (from.y) vars["--lp-y"] = from.y;
  if (from.s !== undefined) vars["--lp-s"] = from.s;
  if (from.rx) vars["--lp-rx"] = from.rx;
  return vars;
};

const animation = {
  animations,
  reverseAnimation,
  getAnimation,
  revealVars,
}

export default animation;