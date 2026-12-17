import { createEffect, createSignal, Show, untrack, useContext, type Component } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { TenantManagerListContext } from "./tenant-manager-context";

const COLORS = {
  blue: "from-blue-600/60 to-blue-600/50",
  amber: "from-amber-600/70 to-amber-600/50",
  green: "from-green-600/70 to-green-600/50",
  red: "from-red-600/70 to-red-600/50",
  purple: "from-purple-600/70 to-purple-600/50",
  pink: "from-pink-600/70 to-pink-600/50",
};

type Props = {
  value?: boolean;
  onChange?: (value: boolean, revert: () => void) => void;
  onLabel?: string;
  offLabel?: string;
  OnIcon?: Component<{ class?: string }>;
  OffIcon?: Component<{ class?: string }>;
  onColor?: string;
  offColor?: string;
  disabled?: boolean;
  site?: string;
  class?: string;
};

/** An on/off switch flipped by dragging its knob across (a deliberate gesture for start/stop and dev/prod). */
function DragToggle(props: Props) {
  const ctx = useContext(TenantManagerListContext);
  const [isOn, setIsOn] = createSignal(untrack(() => !!props.value), { ownedWrite: true });
  const [isDragging, setIsDragging] = createSignal(false, { ownedWrite: true });
  const [dragOffset, setDragOffset] = createSignal(0, { ownedWrite: true });
  let slider: HTMLDivElement | undefined;
  let startPos = 0;
  // Mirrors of the signals for the window listeners (reads lag writes).
  let on = untrack(() => !!props.value);
  let offset = 0;

  createEffect(() => !!props.value, (v) => { on = v; setIsOn(v); });

  const isDisabled = () => !!props.disabled || !!ctx?.updateRows?.().includes(props.site);
  const onLabel = () => props.onLabel ?? "On";
  const offLabel = () => props.offLabel ?? "Off";

  /**
   * Optimistic flip with explicit rollback: the knob moves immediately for
   * instant feedback, and the parent receives a `revert` callback as second
   * argument of `onChange` to snap it back when the change is rejected
   * (confirm cancelled/dismissed, action failed).
   */
  const commit = (next: boolean) => {
    on = next;
    setIsOn(next);
    props.onChange?.(next, () => { on = !next; setIsOn(!next); });
  };

  const move = (clientX: number) => {
    if (!slider) return;
    const half = slider.getBoundingClientRect().width / 2;
    offset = Math.max(-half, Math.min(half, clientX - startPos));
    setDragOffset(offset);
  };
  const onMouseMove = (e: MouseEvent) => move(e.clientX);
  const onTouchMove = (e: TouchEvent) => move(e.touches[0].clientX);

  const end = () => {
    const threshold = 30;
    if (offset > threshold && !on) commit(true);
    else if (offset < -threshold && on) commit(false);
    stop();
  };

  const stop = () => {
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseup", end);
    window.removeEventListener("touchmove", onTouchMove);
    window.removeEventListener("touchend", end);
    setIsDragging(false);
    offset = 0;
    setDragOffset(0);
    startPos = 0;
  };

  const start = (clientX: number) => {
    if (isDisabled()) return;
    setIsDragging(true);
    startPos = clientX;
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", end);
    window.addEventListener("touchmove", onTouchMove);
    window.addEventListener("touchend", end);
  };

  const tone = (active: boolean) => `${active ? "text-white" : "text-gray-500"}`;

  return (
    <div
      ref={slider}
      aria-disabled={isDisabled() ? "true" : undefined}
      class={`relative inline-flex h-8 w-40 cursor-grab select-none items-center rounded-full bg-gray-300/50 active:cursor-grabbing dark:border-gray-700 dark:bg-gray-800/50 ${props.class || ""} ${isDisabled() ? "disabled pointer-events-none cursor-not-allowed opacity-50" : ""}`}
      onMouseDown={(e) => start(e.clientX)}
      onTouchStart={(e) => start(e.touches[0].clientX)}
    >
      <span
        class={`absolute h-7 rounded-full shadow-lg transition-all ${isDragging() ? "duration-0" : "duration-300 ease-in-out"} bg-gradient-to-r ${
          isOn() ? COLORS[props.onColor || "green"] || COLORS.blue : COLORS[props.offColor || "red"] || COLORS.amber
        }`}
        style={{
          width: "49%",
          left: "0.1rem",
          transform: isDragging()
            ? `translateX(${isOn() ? "calc(100% + 0.05rem)" : "0"}) translateX(${dragOffset()}px)`
            : isOn() ? "translateX(calc(100% + 0.05rem))" : "translateX(0)",
        }}
      />

      <span class="pointer-events-none relative z-10 flex flex-1 items-center justify-center gap-2">
        <Show when={props.OffIcon}><Dynamic component={props.OffIcon} class={`h-4 w-4 transition-colors ${tone(!isOn())}`} /></Show>
        <span class={`text-xs font-medium transition-colors ${tone(!isOn())}`}>{offLabel()}</span>
      </span>

      <span class="pointer-events-none relative z-10 flex flex-1 items-center justify-center gap-2">
        <Show when={props.OnIcon}><Dynamic component={props.OnIcon} class={`h-4 w-4 transition-colors ${tone(isOn())}`} /></Show>
        <span class={`text-xs font-medium transition-colors ${tone(isOn())}`}>{onLabel()}</span>
      </span>

      <Show when={isDragging()}>
        <div class="absolute -top-4 left-1/2 -translate-x-1/2 transform whitespace-nowrap text-xs text-gray-400">
          {Math.abs(dragOffset()) > 30 ? `✓ ${isOn() ? offLabel() : onLabel()}` : "← Drag →"}
        </div>
      </Show>
    </div>
  );
}

export default DragToggle;
