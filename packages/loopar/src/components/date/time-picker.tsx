import { createSignal, For } from "solid-js";
import { ToggleGroup, ToggleGroupItem } from "@cn/components/ui/toggle-group";
import { useDesigner } from "@context/designer-context";
import { parseDate, isValidDate } from "@global/date-utils";

type TimePickerProps = {
  /** Called with "HH:mm" each time the user moves a hand or switches AM/PM. */
  handleChange?: (value: string) => void;
  value: string | Date | null;
};

const parseTime = (time: string | Date | null | undefined): { hour24: number; minute: number } => {
  if (!time) return { hour24: 0, minute: 0 };

  if (typeof time === "string" && /^\d{1,2}:\d{2}/.test(time)) {
    const [h, m] = time.split(":");
    return {
      hour24: Math.min(23, Math.max(0, parseInt(h) || 0)),
      minute: Math.min(59, Math.max(0, parseInt(m) || 0)),
    };
  }

  const parsed = parseDate(time);
  if (isValidDate(parsed)) return { hour24: parsed.getHours(), minute: parsed.getMinutes() };

  return { hour24: 0, minute: 0 };
};

type Hand = "Hours" | "Minutes";

const [clockSize, markSize] = [200, 20];
const clockRadius = clockSize / 2;
const markRadius = clockRadius - markSize / 2;
const hourColor = "bg-slate-500";
const minuteColor = "bg-green-500";

const markPosition = (index: number, isHourMark: boolean) => {
  const angle = (index * (isHourMark ? 30 : 6)) * (Math.PI / 180);
  const radius = isHourMark ? markRadius - 15 : markRadius;
  const x = clockRadius + radius * Math.cos(angle) - (isHourMark ? markSize / 2 : 1);
  const y = clockRadius + radius * Math.sin(angle) - (isHourMark ? markSize / 2 : 1);
  return { x, y };
};

/** Analog clock: drag the hour or minute hand, switch AM/PM. */
export default function AnalogTimePicker(props: TimePickerProps) {
  const designer = useDesigner();
  const initial = parseTime(props.value);
  const [hour24, setHour24] = createSignal(initial.hour24, { ownedWrite: true });
  const [minute, setMinute] = createSignal(initial.minute, { ownedWrite: true });
  // Plain mirrors: reads of a signal lag its writes until the next flush.
  let current = { ...initial };
  let dragging: Hand | null = null;
  let clock!: HTMLDivElement;

  const amPm = () => (hour24() >= 12 ? "PM" : "AM");
  const locked = () => !!designer?.designerMode;

  const commit = (next: { hour24?: number; minute?: number }) => {
    const value = { ...current, ...next };
    if (value.hour24 === current.hour24 && value.minute === current.minute) return;
    current = value;
    setHour24(value.hour24);
    setMinute(value.minute);
    props.handleChange?.(`${String(value.hour24).padStart(2, "0")}:${String(value.minute).padStart(2, "0")}`);
  };

  const moveHand = (e: PointerEvent, hand: Hand) => {
    const rect = clock.getBoundingClientRect();
    const angle = Math.atan2(e.clientY - (rect.top + rect.height / 2), e.clientX - (rect.left + rect.width / 2)) + Math.PI / 2;
    const degrees = (angle * (180 / Math.PI) + 360) % 360;

    if (hand === "Minutes") return commit({ minute: Math.min(59, Math.round(degrees / 6) % 60) || 0 });
    const clockHour = (Math.round(degrees / 30) % 12 || 12) % 12;
    commit({ hour24: current.hour24 >= 12 ? clockHour + 12 : clockHour });
  };

  const startDrag = (hand: Hand) => (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (locked()) return;
    dragging = hand;
    clock.setPointerCapture?.(e.pointerId);
    moveHand(e, hand);
  };
  const endDrag = () => { dragging = null; };

  const setAmPm = (next: "AM" | "PM") => {
    if (locked()) return;
    const isPm = current.hour24 >= 12;
    if (next === "PM" && !isPm) commit({ hour24: current.hour24 + 12 });
    if (next === "AM" && isPm) commit({ hour24: current.hour24 - 12 });
  };

  return (
    <div class="flex w-full flex-col items-center p-2">
      <div class="flex w-full items-center justify-end">
        <ToggleGroup value={amPm()} onValueChange={(v) => v && setAmPm(v)}>
          <ToggleGroupItem value="AM">Am</ToggleGroupItem>
          <ToggleGroupItem value="PM">Pm</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div
        ref={clock}
        class="relative touch-none rounded-full border-4 border-slate-600"
        style={{ width: `${clockSize + 10}px`, height: `${clockSize + 10}px`, padding: "85px" }}
        onPointerMove={(e) => dragging && !locked() && moveHand(e, dragging)}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <For each={Array.from({ length: 12 }, (_, i) => i)}>{(index) => {
          const { x, y } = markPosition(index, true);
          return (
            <div class="absolute h-5 w-5 select-none rounded-full text-center leading-5" style={{ left: `${x}px`, top: `${y}px` }}>
              {index + 3 > 12 ? index - 9 : index + 3}
            </div>
          );
        }}</For>

        <For each={Array.from({ length: 60 }, (_, i) => i)}>{(index) => {
          const isHourMark = index % 5 === 0;
          const { x, y } = markPosition(index, false);
          return (
            <div
              class={`absolute rounded-full ${isHourMark ? hourColor : minuteColor}`}
              style={{
                left: `${isHourMark ? x - 3 : x}px`,
                top: `${y}px`,
                width: `${isHourMark ? 10 : 6}px`,
                height: `${isHourMark ? 3 : 1}px`,
                transform: `rotate(${index * 6}deg)`,
              }}
            />
          );
        }}</For>
        <div class={`rounded-full ${hourColor}`} style={{ width: "100%", height: "100%" }}>
          <div
            class={`absolute cursor-grab rounded ${hourColor}`}
            style={{
              width: "18px",
              height: `${clockRadius * 0.6}px`,
              left: "calc(50% - 9px)",
              bottom: "50%",
              transform: `rotate(${(hour24() % 12) * 30}deg)`,
              "transform-origin": "50% 100%",
            }}
            onPointerDown={startDrag("Hours")}
          />
          <div
            class={`absolute w-[12px] cursor-grab rounded ${minuteColor}`}
            style={{
              height: `${clockRadius * 0.85}px`,
              left: "calc(50% - 6px)",
              bottom: "50%",
              transform: `rotate(${minute() * 6}deg)`,
              "transform-origin": "50% 100%",
            }}
            onPointerDown={startDrag("Minutes")}
          />
          <div class={`absolute h-6 w-6 rounded-full ${minuteColor}`} style={{ left: "50%", top: "50%", transform: "translate(-50%, -50%)" }} />
          <div class="absolute h-4 w-4 rounded-full bg-slate-800" style={{ left: "50%", top: "50%", transform: "translate(-50%, -50%)" }} />
        </div>
      </div>
    </div>
  );
}
