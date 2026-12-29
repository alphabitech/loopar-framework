import animation from "../../loopar/animation";

const DEFAULTS = { open_animation: "zoom-in", dialog_duration: 300 };

// "random" isn't a choice for a dialog, and the motion-only ones (drift-*) don't fade.
const NAMES = Object.keys(animation.animations()).filter((name) => name !== "random" && !name.startsWith("drift-"));

const vars = (side: "in" | "out", from: Record<string, any> = {}) => Object.fromEntries(
  ["x", "y", "s", "rx"].filter((key) => from[key] !== undefined).map((key) => [`--lpd-${side}-${key}`, from[key]]),
);

/**
 * What a dialog gets to come in and go out animated (dialog-motion.css), from
 * the element's own fields: `dialog` goes on the dialog, `overlay` on the
 * backdrop when it is an element of its own (a native <dialog> has ::backdrop).
 * Without a closing animation it leaves the way it came; a chosen one plays in
 * its own direction ("fade-down" comes in downwards and goes out downwards).
 */
export function dialogMotion(data: Record<string, any> = {}): Record<"dialog" | "overlay", Record<string, any>> {
  const open = data.open_animation || DEFAULTS.open_animation;
  if (open === "none") return { dialog: { className: "!animate-none" }, overlay: { className: "!animate-none" } };

  const from = animation.animations()[open]?.from;
  const to = data.close_animation ? animation.animations()[animation.reverseAnimation(data.close_animation)]?.from : from;
  const duration = { "--lpd-dur": `${Number(data.dialog_duration) || DEFAULTS.dialog_duration}ms` };

  return {
    dialog: { className: "lp-dialog", style: { ...duration, ...vars("in", from), ...vars("out", to) } },
    overlay: { className: "lp-dialog", style: duration },
  };
}

/** The fields of the elements that open a dialog. */
export const dialogMotionFields = () => ({
  group: "animation",
  elements: {
    open_animation: {
      element: SELECT,
      data: {
        label: "Dialog Opening",
        options: ["none", ...NAMES],
        default_value: DEFAULTS.open_animation,
        description: "How the dialog comes in.",
      },
    },
    close_animation: {
      element: SELECT,
      data: {
        label: "Dialog Closing",
        options: [{ value: "", label: "Same as opening" }, ...NAMES.map((name) => ({ value: name, label: name }))],
        description: "How the dialog goes out.",
      },
    },
    dialog_duration: {
      element: INPUT,
      data: { label: "Dialog Duration (ms)", format: "number", default_value: DEFAULTS.dialog_duration },
    },
  },
});
