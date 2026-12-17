import { createMemo, createSignal, For, Show } from "solid-js";
import { ChevronLeftIcon, ChevronRightIcon } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { buttonVariants } from "@cn/components/ui/button";

/** A day that can't be picked: a date, a range bound, or a test. */
export type DayMatcher =
  | Date
  | { before: Date }
  | { after: Date }
  | { from: Date; to: Date }
  | ((day: Date) => boolean);

export type DateRange = { from?: Date; to?: Date };

type BaseProps = {
  class?: string;
  /** Days that can't be picked. */
  disabled?: DayMatcher | DayMatcher[];
  /** Month shown first (defaults to the selection's, else today's). */
  defaultMonth?: Date;
  onMonthChange?: (month: Date) => void;
  /** Days of the previous/next month fill the first and last week. */
  showOutsideDays?: boolean;
  /** 0 = Sunday. */
  weekStartsOn?: number;
  /** Month and year as selects in the caption, for far dates. */
  captionLayout?: "label" | "dropdown";
  fromYear?: number;
  toYear?: number;
  autoFocus?: boolean;
};

export type CalendarProps =
  | (BaseProps & { mode?: "single"; selected?: Date | null; onSelect?: (day: Date | undefined) => void })
  | (BaseProps & { mode: "range"; selected?: DateRange | null; onSelect?: (range: DateRange | undefined) => void });

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sameDay = (a?: Date | null, b?: Date | null) =>
  !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const matches = (day: Date, matcher: DayMatcher): boolean => {
  if (typeof matcher === "function") return matcher(day);
  if (matcher instanceof Date) return sameDay(day, matcher);
  const t = day.getTime();
  if ("from" in matcher) return t >= startOfDay(matcher.from).getTime() && t <= startOfDay(matcher.to).getTime();
  if ("before" in matcher) return t < startOfDay(matcher.before).getTime();
  if ("after" in matcher) return t > startOfDay(matcher.after).getTime();
  return false;
};

/** Six weeks of days around `month`, starting on `weekStartsOn`. */
const monthGrid = (month: Date, weekStartsOn: number) => {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() - weekStartsOn + 7) % 7;
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
  const weeks: Date[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: Date[] = [];
    for (let d = 0; d < 7; d++) week.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d));
    weeks.push(week);
  }
  return weeks;
};

/**
 * Month calendar: single day or range selection, disabled days, keyboard
 * navigation (arrows, Home/End, PageUp/PageDown).
 */
function Calendar(props: CalendarProps) {
  const weekStartsOn = () => props.weekStartsOn ?? 0;
  const initialMonth = () => {
    const sel = props.selected as any;
    const day = props.defaultMonth ?? (sel instanceof Date ? sel : sel?.from) ?? new Date();
    return new Date(day.getFullYear(), day.getMonth(), 1);
  };
  const [month, setMonth] = createSignal(initialMonth(), { ownedWrite: true });
  const [focused, setFocused] = createSignal<Date | null>(null, { ownedWrite: true });
  let grid!: HTMLDivElement;

  const goTo = (m: Date) => {
    const next = new Date(m.getFullYear(), m.getMonth(), 1);
    setMonth(next);
    props.onMonthChange?.(next);
  };

  const weeks = createMemo(() => monthGrid(month(), weekStartsOn()));
  const weekdays = createMemo(() => {
    const base = weeks()[0];
    return base.map((d) => d.toLocaleString(undefined, { weekday: "short" }).slice(0, 2));
  });
  const today = startOfDay(new Date());

  const isDisabled = (day: Date) => {
    const list = props.disabled == null ? [] : Array.isArray(props.disabled) ? props.disabled : [props.disabled];
    return list.some((m) => matches(day, m));
  };
  const range = () => (props.mode === "range" ? ((props.selected as DateRange) || {}) : {});
  const isSelected = (day: Date) => {
    if (props.mode === "range") {
      const { from, to } = range();
      if (from && to) return day >= startOfDay(from) && day <= startOfDay(to);
      return sameDay(day, from);
    }
    return sameDay(day, props.selected as Date);
  };

  const pick = (day: Date) => {
    if (isDisabled(day)) return;
    if (day.getMonth() !== month().getMonth()) goTo(day);
    if (props.mode === "range") {
      const { from, to } = range();
      const onSelect = props.onSelect as (r: DateRange | undefined) => void;
      if (!from || (from && to)) return onSelect?.({ from: day, to: undefined });
      return onSelect?.(day < from ? { from: day, to: from } : { from, to: day });
    }
    const onSelect = props.onSelect as (d: Date | undefined) => void;
    onSelect?.(sameDay(day, props.selected as Date) ? undefined : day);
  };

  const moveFocus = (day: Date) => {
    setFocused(day);
    if (day.getMonth() !== month().getMonth() || day.getFullYear() !== month().getFullYear()) goTo(day);
    queueMicrotask(() => grid?.querySelector<HTMLElement>(`[data-day="${day.toDateString()}"]`)?.focus());
  };

  const onKeyDown = (e: KeyboardEvent, day: Date) => {
    const shift = (days: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
    const keys: Record<string, () => Date> = {
      ArrowLeft: () => shift(-1),
      ArrowRight: () => shift(1),
      ArrowUp: () => shift(-7),
      ArrowDown: () => shift(7),
      Home: () => shift(-((day.getDay() - weekStartsOn() + 7) % 7)),
      End: () => shift(6 - ((day.getDay() - weekStartsOn() + 7) % 7)),
      PageUp: () => new Date(day.getFullYear(), day.getMonth() - (e.shiftKey ? 12 : 1), day.getDate()),
      PageDown: () => new Date(day.getFullYear(), day.getMonth() + (e.shiftKey ? 12 : 1), day.getDate()),
    };
    if (keys[e.key]) {
      e.preventDefault();
      moveFocus(keys[e.key]());
    }
  };

  // The day that takes Tab focus: the focused one, else the selection, else today.
  const tabDay = createMemo(() => {
    const inMonth = (d?: Date | null) => d && d.getMonth() === month().getMonth() && d.getFullYear() === month().getFullYear();
    const sel = props.mode === "range" ? range().from : (props.selected as Date);
    if (inMonth(focused())) return focused()!;
    if (inMonth(sel)) return startOfDay(sel!);
    if (inMonth(today)) return today;
    return month();
  });

  const years = () => {
    const now = new Date().getFullYear();
    const from = props.fromYear ?? now - 100;
    const to = props.toYear ?? now + 10;
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  };
  const monthNames = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString(undefined, { month: "short" }));

  const navClass = cn(buttonVariants({ variant: "ghost" }), "size-8 p-0 select-none");
  const selectClass = "h-8 rounded-md border border-input bg-transparent px-1.5 text-sm font-medium outline-none focus:border-ring";

  return (
    <div class={cn("w-fit bg-background p-3", props.class)}>
      <div class="relative flex h-8 items-center justify-center px-8">
        <button type="button" class={cn(navClass, "absolute left-0")} aria-label="Previous month"
          onClick={() => goTo(new Date(month().getFullYear(), month().getMonth() - 1, 1))}>
          <ChevronLeftIcon class="size-4" />
        </button>
        <Show
          when={props.captionLayout === "dropdown"}
          fallback={<div class="text-sm font-medium select-none" aria-live="polite">
            {month().toLocaleString(undefined, { month: "long", year: "numeric" })}
          </div>}
        >
          <div class="flex items-center gap-1.5">
            <select class={selectClass} aria-label="Month" value={month().getMonth()}
              onChange={(e) => goTo(new Date(month().getFullYear(), Number(e.currentTarget.value), 1))}>
              <For each={monthNames}>{(name, i) => <option value={i()}>{name}</option>}</For>
            </select>
            <select class={selectClass} aria-label="Year" value={month().getFullYear()}
              onChange={(e) => goTo(new Date(Number(e.currentTarget.value), month().getMonth(), 1))}>
              <For each={years()}>{(y) => <option value={y}>{y}</option>}</For>
            </select>
          </div>
        </Show>
        <button type="button" class={cn(navClass, "absolute right-0")} aria-label="Next month"
          onClick={() => goTo(new Date(month().getFullYear(), month().getMonth() + 1, 1))}>
          <ChevronRightIcon class="size-4" />
        </button>
      </div>
      <div ref={grid} role="grid" class="mt-4 w-full">
        <div class="flex" role="row">
          <For each={weekdays()}>{(w) => (
            <div role="columnheader" class="flex-1 text-center text-[0.8rem] font-normal text-muted-foreground select-none">{w}</div>
          )}</For>
        </div>
        <For each={weeks()}>{(week) => (
          <div class="mt-2 flex w-full" role="row">
            <For each={week}>{(day) => {
              const outside = () => day.getMonth() !== month().getMonth();
              const selected = () => isSelected(day);
              const rangeEdge = () => props.mode === "range" && (sameDay(day, range().from) || sameDay(day, range().to));
              const rangeMiddle = () => props.mode === "range" && selected() && !rangeEdge();
              return (
                <div role="gridcell" class={cn("relative size-8 flex-1 p-0 text-center", rangeMiddle() && "bg-accent")}>
                  <Show when={!outside() || props.showOutsideDays !== false}>
                    <button
                      type="button"
                      data-day={day.toDateString()}
                      tabindex={sameDay(day, tabDay()) ? 0 : -1}
                      disabled={isDisabled(day)}
                      aria-selected={selected() ? "true" : "false"}
                      aria-label={day.toLocaleDateString(undefined, { dateStyle: "full" })}
                      class={cn(
                        buttonVariants({ variant: "ghost" }),
                        "size-8 p-0 font-normal",
                        outside() && "text-muted-foreground opacity-60",
                        sameDay(day, today) && !selected() && "bg-accent text-accent-foreground",
                        (selected() && !rangeMiddle()) && "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
                        rangeMiddle() && "rounded-none",
                        "disabled:pointer-events-none disabled:opacity-40",
                      )}
                      onClick={() => pick(day)}
                      onKeyDown={(e) => onKeyDown(e, day)}
                      onFocus={() => setFocused(day)}
                      ref={(el) => { if (props.autoFocus && sameDay(day, tabDay())) queueMicrotask(() => el.focus()); }}
                    >
                      {day.getDate()}
                    </button>
                  </Show>
                </div>
              );
            }}</For>
          </div>
        )}</For>
      </div>
    </div>
  );
}

export { Calendar };
