import { createSignal, Show } from "solid-js";
import {Button} from "@cn/components/ui/button";
import {useDocument} from "@loopar/document";
import { useViewOptions } from "@loopar/document";
import { ChevronRight, Check } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import loopar from "loopar";
import { domProps } from "@@tools/dom-props";
import { VARIANTS } from "./base/ComponentDefaults";
import { IconLabel, iconMetaFields, BUTTON_SIZES } from "@link";

const buttons = {
  primary: "primary",
  secondary: "secondary",
  default: "default",
  ghost: "ghost",
  destructive: "destructive",
};

/** A slide-to-confirm control: the action runs once the handle reaches the end. */
export const SlideButton = (props: Record<string, any>) => {
  let track: HTMLDivElement;
  let handle: HTMLDivElement;
  const [offset, setOffset] = createSignal(0);
  const [confirmed, setConfirmed] = createSignal(false);
  const [dragging, setDragging] = createSignal(false);
  const state = { startX: 0, max: 0, offset: 0 };
  const threshold = () => props.threshold ?? 0.95;
  const disabled = () => !!props.disabled;

  const setOffsetSafe = (v?) => {
    state.offset = v;
    setOffset(v);
  };

  const computeMax = () => {
    if (!track || !handle) return 0;
    return Math.max(0, track.offsetWidth - handle.offsetWidth - 4);
  };

  const onPointerDown = (e?) => {
    if (disabled() || confirmed()) return;
    e.preventDefault();
    e.stopPropagation();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    state.max = computeMax();
    state.startX = clientX - state.offset;
    setDragging(true);

    const onMove = (ev?) => {
      const cx = ev.touches ? ev.touches[0].clientX : ev.clientX;
      setOffsetSafe(Math.max(0, Math.min(state.max, cx - state.startX)));
    };

    const onUp = () => {
      const reached = state.max > 0 && state.offset >= state.max * threshold();
      if (reached) {
        setOffsetSafe(state.max);
        setConfirmed(true);
        props.onConfirm?.();
      } else {
        setOffsetSafe(0);
      }
      setDragging(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onUp);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onUp);
  };

  const progress = () => Math.min(1, offset() / (state.max || 1));
  const text = () => props.text ?? "Slide to confirm";

  return (
    <div
      ref={track}
      role="slider"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress() * 100)}
      aria-label={text()}
      aria-disabled={disabled() || confirmed() ? "true" : "false"}
      class={cn(
        "relative w-full sm:w-72 h-11 rounded-md border border-input bg-secondary/40 overflow-hidden select-none",
        (disabled() || confirmed()) && "opacity-90",
        props.class
      )}
    >
      <div
        class={cn("absolute inset-y-0 left-0 bg-primary", !dragging() && "transition-[width] duration-200 ease-out")}
        style={{ width: `${(progress() * 100).toFixed(2)}%` }}
      />
      <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span class={cn("text-sm font-medium tracking-wide transition-colors", progress() > 0.55 ? "text-primary-foreground" : "text-foreground/80")}>
          {confirmed() ? (props.confirmedText ?? "Confirmed") : text()}
        </span>
      </div>
      <div
        ref={handle}
        onMouseDown={onPointerDown}
        onTouchStart={onPointerDown}
        class={cn(
          "absolute top-0.5 left-0.5 h-10 w-10 rounded-md flex items-center justify-center shadow",
          "bg-primary text-primary-foreground",
          dragging() ? "cursor-grabbing" : "cursor-grab",
          !dragging() && "transition-transform duration-200 ease-out",
          (disabled() || confirmed()) && "cursor-default"
        )}
        style={{ transform: `translateX(${offset()}px)` }}
      >
        <Show when={confirmed()} fallback={<ChevronRight size={20} />}>
          <Check size={20} />
        </Show>
      </div>
    </div>
  );
};

export default function MetaButton(props?) {
  const data = (): Record<string, any> => props.data || {};
  const doc = useDocument();
  const viewOptions = useViewOptions();

  // Static (`data.disabled`) or runtime (`ctrl.setFieldDf(name, "disabled", …)`,
  // merged into data by Meta): a disabled button neither looks nor acts clickable.
  const disabled = () => loopar.utils.trueValue(data().disabled);

  /**
   * View handlers first, then controller methods (`(ctrl)` and `this` both
   * work). With neither, a form sends the action to the server as is
   * (`action<Name>` of the entity's controller), so a button that only runs
   * server code needs no client code. `data.confirm` asks first, whichever runs.
   */
  const performAction = () => {
    const docRef = doc.docRef;
    const action = data().action;
    if (disabled() || !action || !docRef) return;
    const handler = viewOptions.handlers?.[action] ?? docRef[action];
    let run;
    if (typeof handler === "function") {
      run = () => handler.call(docRef, docRef);
    } else if (typeof docRef.send === "function") {
      run = () => docRef.send({ action, notRequireChanges: true }, null, () => {});
    } else {
      return loopar.throw("Action not Defined", `Action ${action} not found in model`);
    }
    const question = String(data().confirm || "").trim();
    question ? loopar.confirm(question, run) : run();
  };

  const handleClick = (e?) => {
    e.preventDefault();
    performAction();
  };

  return (
    <Show
      when={data().slide}
      fallback={
        <Button
          {...domProps(props)}
          variant={buttons[data().variant] || buttons.default}
          size={BUTTON_SIZES.some(s => s.value === data().size) ? data().size : undefined}
          onClick={handleClick}
          disabled={disabled()}
          class={props.class}
        >
          <IconLabel icon={data().icon} position={data().icon_position}>{data().label || "Button"}</IconLabel>
        </Button>
      }
    >
      <SlideButton
        text={data().slide_text || data().label || "Slide to confirm"}
        confirmedText={data().slide_confirmed_text || "Confirmed"}
        threshold={typeof data().slide_threshold === "number" ? data().slide_threshold : 0.95}
        onConfirm={performAction}
        class={props.class}
      />
    </Show>
  );
}

MetaButton.metaFields =()=>{
  return [{
    group: "form",
    elements: {
      action: {
        element: INPUT,
        data: {
          description:
            "Action to run: a handler of the view or a method of the form's controller (save, print...). Otherwise the form sends it to the server (action<Name> of the entity's controller).",
        },
      },
      confirm: {
        element: TEXTAREA,
        data: {
          description:
            "Question asked before running the action (e.g. for actions that change or delete data). Empty: runs at once.",
        },
      },
      variant: {
        element: SELECT,
        data: {
          options: Object.keys(VARIANTS).map(k => ({ value: VARIANTS[k], label: k })),
        },
      },
      ...iconMetaFields(),
      slide: {
        element: SWITCH,
        data: {
          description:
            "Render this button as a slide-to-confirm control. Useful for destructive or otherwise sensitive actions.",
        },
      },
      slide_text: {
        element: INPUT,
        data: {
          description:
            "Label shown on the slide track while idle. Falls back to the button label or 'Slide to confirm'.",
        },
      },
      slide_confirmed_text: {
        element: INPUT,
        data: {
          description:
            "Label shown once the user has completed the slide. Defaults to 'Confirmed'.",
        },
      },
    },
  }];
}
