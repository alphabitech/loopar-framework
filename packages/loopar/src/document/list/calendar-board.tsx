import { createEffect, createMemo, createSignal, For, onSettled, Show, untrack } from "solid-js";
import loopar from "loopar";
import { Calendar } from "fullcalendar";
import themePlugin from "fullcalendar/themes/classic";
import dayGridPlugin from "fullcalendar/daygrid";
import timeGridPlugin from "fullcalendar/timegrid";
import listPlugin from "fullcalendar/list";
import interactionPlugin, { Draggable } from "fullcalendar/interaction";
import esLocale from "fullcalendar/locales/es";
import "fullcalendar/skeleton.css";
import "fullcalendar/themes/classic/theme.css";
import "fullcalendar/themes/classic/palette.css";
import "./calendar-board.css";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, LayersIcon, Loader2, UserIcon } from "@@tools/icons";
import { Button } from "@cn/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { cn } from "@cn/lib/utils";
import { EntryModal } from "@loopar/entry-modal-host";
import { usePersist } from "@services/persist-state";
import { canOn, useAuth } from "@context/permissions";
import { __ } from "@global/i18n";
import { addDays, dayOf, diffDays, frequencyOf, occurrenceDays, shiftWeekdays } from "@global/calendar";

/**
 * The calendar (FullCalendar): month, week, day and agenda over one or more
 * layers. A layer is an entity with date fields (global/calendar.ts); its
 * records come from `{Entity}/list?calendar=range`. Moving or resizing an
 * event is a plain `update` of the record's date fields; picking a slot or
 * an event opens the entity's own form in a modal.
 *
 * Loaded lazily (list/calendar.tsx): the library never reaches the main bundle.
 */

const EVENT = "Event";
const PLUGINS = [themePlugin, dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin];
const LOCALES = [esLocale];
const VIEWS: [string, () => string][] = [
  ["dayGridMonth", () => __("Month")],
  ["timeGridWeek", () => __("Week")],
  ["timeGridDay", () => __("Day")],
  ["listWeek", () => __("Agenda")],
];
const COLORS = {
  blue: "#3b82f6", amber: "#d97706", green: "#16a34a", red: "#dc2626", violet: "#7c3aed", gray: "#6b7280",
};
// Layers without a state or a calendar take one of these, in order.
const LAYER_COLORS = ["#0891b2", "#7c3aed", "#d97706", "#16a34a", "#db2777", "#6b7280"];

const truthy = (value?) => [1, "1", true, "true"].includes(value);
const pad = (n?) => String(n).padStart(2, "0");
const ymd = (date?) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** Stored date-time → `YYYY-MM-DDTHH:mm:ss` (wall clock). */
const iso = (value?) => {
  const text = String(value).replace(" ", "T");
  return text.length <= 10 ? `${text.slice(0, 10)}T00:00:00` : text.slice(0, 19);
};
/** FullCalendar's ISO string → the stored `YYYY-MM-DD HH:mm:ss`. */
const stored = (str?) => `${str.slice(0, 10)} ${str.length > 10 ? str.slice(11, 19).padEnd(8, ":00") : "00:00:00"}`;

/** Title of what a view shows: the month, the days of the week, or the day. */
function rangeTitle(view?) {
  const from = view.currentStart;
  const to = new Date(view.currentEnd.getTime() - 1); // currentEnd is exclusive
  const language = loopar.language || undefined;
  if (view.type.startsWith("dayGridMonth")) return new Intl.DateTimeFormat(language, { month: "long", year: "numeric" }).format(from);
  if (ymd(from) === ymd(to)) return new Intl.DateTimeFormat(language, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(from);
  return new Intl.DateTimeFormat(language, { month: "short", day: "numeric", year: "numeric" }).formatRange(from, to);
}

/** Users of an `assigned_to` value: a JSON list (multiple) or one name. */
function assignees(value?) {
  if (value === null || value === undefined || value === "") return [];
  if (Array.isArray(value)) return value.map(String);
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [String(parsed)];
  } catch {
    return [String(value)];
  }
}

const titleOf = (row?, fields?) =>
  (fields || []).map((f) => row[f]).filter((v) => v !== null && v !== undefined && v !== "").join(" - ") || row.name;

/**
 * A record of `layer` as FullCalendar events between `from` and `to`: one,
 * or one per repetition when it recurs. None when it has no start (or its
 * calendar is off).
 */
function toEvents(row?, layer?, meta?, calendars?, layerColor?, from?, to?) {
  const startDay = dayOf(row[layer.start]);
  if (!startDay) return [];
  const endDay = layer.end ? dayOf(row[layer.end]) : null;
  const allDay = !layer.time || (!!layer.allDay && truthy(row[layer.allDay]));

  let color = layerColor;
  if (layer.entity === EVENT) {
    const calendar = calendars.find((c) => c.name === row.calendar);
    if (calendar?.disabled) return [];
    color = COLORS[calendar?.color] || COLORS.blue;
  } else if (meta?.states && COLORS[meta.states.colors[row[meta.states.field]]]) {
    color = COLORS[meta.states.colors[row[meta.states.field]]];
  }

  const recurring = !!frequencyOf(row, layer);
  const editable = layer.editable && canOn(layer.entity, "update", row);
  const title = titleOf(row, meta?.titleFields);

  return occurrenceDays(row, layer, from, to).map((day) => {
    const shift = diffDays(day, startDay);
    let start, end;
    if (allDay) {
      start = day;
      end = addDays(endDay && endDay > startDay ? endDay : startDay, shift + 1); // exclusive
    } else {
      start = `${day}T${iso(row[layer.start]).slice(11)}`;
      const to_ = layer.end && row[layer.end] ? iso(row[layer.end]) : null;
      end = to_ && to_ > iso(row[layer.start]) ? `${addDays(to_.slice(0, 10), shift)}T${to_.slice(11)}` : undefined;
    }
    return {
      id: recurring ? `${layer.entity}|${row.name}|${day}` : `${layer.entity}|${row.name}`,
      title,
      start,
      end,
      allDay,
      color,
      contrastColor: "#fff",
      startEditable: editable,
      durationEditable: editable && !!layer.end,
      extendedProps: { layer, row, recurring },
    };
  });
}

/** `value` (a day, or `YYYY-MM-DDTHH:mm:ss`) moved by a FullCalendar duration, in the same wall-clock form. */
function moved(value?, duration?) {
  const dated = value.length <= 10;
  const date = new Date(dated ? `${value}T00:00:00` : value);
  date.setMonth(date.getMonth() + (duration?.years || 0) * 12 + (duration?.months || 0));
  date.setDate(date.getDate() + (duration?.days || 0));
  date.setTime(date.getTime() + (duration?.milliseconds || 0));
  const text = `${ymd(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return dated && !(duration?.milliseconds) ? text.slice(0, 10) : text;
}

/**
 * A recurring record after one of its repetitions was moved or resized: the
 * same change applied to the record itself, so the whole series follows.
 * Shaped like the FullCalendar event `valuesOf` reads.
 */
function seriesAfter(info?, layer?, row?) {
  const startDay = dayOf(row[layer.start]);
  const endDay = layer.end ? dayOf(row[layer.end]) : null;
  const wasAllDay = !layer.time || (!!layer.allDay && truthy(row[layer.allDay]));
  const start = wasAllDay ? startDay : iso(row[layer.start]);
  const end = wasAllDay
    ? addDays(endDay && endDay > startDay ? endDay : startDay, 1)
    : (layer.end && row[layer.end] ? iso(row[layer.end]) : null);

  const startDelta = info.delta || info.startDelta;
  const endDelta = info.delta || info.endDelta;
  // Dropped between the all-day row and the time grid: FullCalendar resets the length.
  const keepsEnd = !!info.event.end && end && info.event.allDay === wasAllDay;
  return {
    allDay: info.event.allDay,
    startStr: moved(start, startDelta),
    end: keepsEnd,
    endStr: keepsEnd ? moved(end, endDelta) : "",
  };
}

/** Field values to store for an event as FullCalendar now shows it, or null when the layer can't hold it. */
function valuesOf(event?, layer?, row?) {
  const start = event.startStr;
  const end = event.end ? event.endStr : null;

  if (!layer.time) {
    const from = start.slice(0, 10);
    const values = { [layer.start]: from };
    if (layer.end) {
      const to = end ? addDays(end.slice(0, 10), event.allDay ? -1 : 0) : from;
      values[layer.end] = to <= from && !dayOf(row[layer.end]) ? null : (to < from ? from : to);
    }
    return values;
  }

  if (event.allDay) {
    if (!layer.allDay) return null;
    const from = start.slice(0, 10);
    const to = end ? addDays(end.slice(0, 10), -1) : from;
    return {
      [layer.start]: `${from} 00:00:00`,
      ...(layer.end ? { [layer.end]: `${to < from ? from : to} 00:00:00` } : {}),
      [layer.allDay]: 1,
    };
  }

  return {
    [layer.start]: stored(start),
    ...(layer.end ? { [layer.end]: end ? stored(end) : null } : {}),
    ...(layer.allDay ? { [layer.allDay]: 0 } : {}),
  };
}

type TrayData = { rows: any[]; total: number; page: number; loading: boolean };

function Toolbar(props: {
  api: () => Calendar | null;
  title: string;
  view: string;
  onView: (id: string) => void;
  loading: boolean;
  layers: any[];
  hidden: string[];
  onToggleLayer: (name: string) => void;
  mine: boolean;
  onMine: (() => void) | null;
}) {
  return (
    <div class="flex flex-wrap items-center gap-2 pb-3">
      <Button variant="secondary" size="sm" onClick={() => props.api()?.today()}>{__("Today")}</Button>
      <Button variant="ghost" size="icon" class="size-8" onClick={() => props.api()?.prev()} title={__("Previous")}>
        <ChevronLeftIcon class="size-4" />
      </Button>
      <Button variant="ghost" size="icon" class="size-8" onClick={() => props.api()?.next()} title={__("Next")}>
        <ChevronRightIcon class="size-4" />
      </Button>
      <h2 class="min-w-0 flex-1 truncate text-base font-semibold first-letter:uppercase">{props.title}</h2>
      <Show when={props.loading}><Loader2 class="size-4 animate-spin text-muted-foreground" /></Show>

      <Show when={props.onMine}>
        <Button variant={props.mine ? "default" : "secondary"} size="sm" onClick={() => props.onMine()} title={__("Only what is assigned to me")} aria-pressed={props.mine ? "true" : "false"}>
          <UserIcon class="size-4" />
          <span class="pl-1.5">{__("Mine")}</span>
        </Button>
      </Show>

      <Show when={props.layers.length > 1}>
        <DropdownMenu placement="bottom-end">
          <DropdownMenuTrigger as={Button} variant="secondary" size="sm" title={__("Layers")}>
            <LayersIcon class="size-4" />
            <span class="pl-1.5">{__("Layers")}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <For each={props.layers}>{(layer) => (
              <DropdownMenuItem class="gap-2" closeOnSelect={false} onSelect={() => props.onToggleLayer(layer.entity)}>
                <span class="size-2.5 rounded-full" style={{ background: layer.color }} />
                <span class="flex-1">{__(layer.entity)}</span>
                <CheckIcon class={cn("size-4 text-muted-foreground", props.hidden.includes(layer.entity) && "invisible")} />
              </DropdownMenuItem>
            )}</For>
          </DropdownMenuContent>
        </DropdownMenu>
      </Show>

      <div class="inline-flex rounded-md border bg-muted/40 p-0.5">
        <For each={VIEWS}>{([id, label]) => (
          <button
            type="button"
            onClick={() => props.onView(id)}
            class={cn(
              "rounded px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
              props.view === id && "bg-background text-foreground shadow-sm",
            )}
          >
            {label()}
          </button>
        )}</For>
      </div>
    </div>
  );
}

/** Records of the main layer without a date: dragged onto the calendar to schedule them. */
function Tray(props: {
  ref: (el: HTMLDivElement) => void;
  data: TrayData | null;
  active: boolean;
  titleFields: string[];
  canDrag: (row: any) => boolean;
  onOpen: (row: any) => void;
  onMore: () => void;
}) {
  return (
    <div class="flex w-full shrink-0 flex-col rounded-xl border bg-muted/30 lg:w-60">
      <div class="flex items-center justify-between gap-2 border-b px-3 py-2">
        <span class="text-xs font-medium text-muted-foreground">{__("Unscheduled")}</span>
        <span class="text-xs text-muted-foreground">{props.data?.total ?? "…"}</span>
      </div>
      <div
        ref={props.ref}
        class={cn("flex min-h-20 flex-1 flex-col gap-1.5 p-2 transition-colors", props.active && "rounded-b-xl bg-primary/10 ring-2 ring-inset ring-primary/40")}
      >
        <For each={props.data?.rows || []}>{(row) => (
          <div
            data-unscheduled={props.canDrag(row) ? row.name : undefined}
            onClick={() => props.onOpen(row)}
            title={titleOf(row, props.titleFields)}
            class={cn("select-none truncate rounded-md border bg-card px-2 py-1.5 text-xs font-medium", props.canDrag(row) ? "cursor-grab" : "cursor-pointer")}
          >
            {titleOf(row, props.titleFields)}
          </div>
        )}</For>
        <Show when={props.data && props.data.total === 0}>
          <p class="px-1 py-2 text-xs text-muted-foreground">{__("Drag a record here to clear its date.")}</p>
        </Show>
        <Show when={props.data && props.data.rows.length < props.data.total}>
          <Button variant="ghost" size="sm" onClick={props.onMore} disabled={props.data.loading}>
            {props.data.loading ? __("Loading…") : __("Show more ({0})", [props.data.total - props.data.rows.length])}
          </Button>
        </Show>
      </div>
    </div>
  );
}

export default function CalendarBoard(props: {
  entity: string;
  layers: any[];
  calendars?: any[];
  filters?: string;
  titleFields?: string[];
  weekStart?: number;
}) {
  let host!: HTMLDivElement;
  let trayEl: HTMLDivElement | undefined;
  let calendar: Calendar | null = null;
  const api = () => calendar;

  const entity = () => props.entity;
  const calendars = () => props.calendars || [];
  const filters = () => props.filters || "";
  const titleFields = () => props.titleFields || [];

  const [view, setView] = usePersist<string>(() => `${entity()}_calendarView`, "dayGridMonth");
  const [hiddenLayers, setHiddenLayers] = usePersist<string[] | null>(() => `${entity()}_calendarHidden`, null);

  // "Mine": of the layers that say who a record is for, only the user's own.
  const auth = useAuth();
  const [mineOnly, setMineOnly] = usePersist<boolean | string>(() => `${entity()}_calendarMine`, false);
  const mine = () => mineOnly() === true || mineOnly() === "true";

  const [title, setTitle] = createSignal("", { ownedWrite: true });
  const [loading, setLoading] = createSignal(false, { ownedWrite: true });
  const [opened, setOpened] = createSignal<string | null>(null, { ownedWrite: true });
  const [tray, setTray] = createSignal<TrayData | null>(null, { ownedWrite: true });
  const [overTray, setOverTray] = createSignal(false, { ownedWrite: true });
  const [draggingMain, setDraggingMain] = createSignal(false, { ownedWrite: true });

  const layers = createMemo(() => props.layers.map((layer, i) => ({
    ...layer,
    color: layer.entity === EVENT ? COLORS.blue : LAYER_COLORS[i % LAYER_COLORS.length],
  })));
  const main = () => layers().find((l) => l.entity === entity()) || layers()[0];
  // Until the user picks: ranges (projects, shifts…) show, single dates
  // (a quote's date, a hire date…) wait in the Layers menu.
  const hidden = createMemo(() => {
    const h = hiddenLayers();
    return Array.isArray(h) ? h : layers().filter((l) => l.entity !== entity() && !l.end).map((l) => l.entity);
  });
  // Where a picked slot creates a record: an Event when there are events, else the list's own entity.
  const target = () => [layers().find((l) => l.entity === EVENT), main()].find((l) => l?.creatable) || null;

  const refetch = () => calendar?.refetchEvents();

  // One event source per visible layer. The list's filters apply to its own entity only.
  const eventSources = createMemo(() => {
    const own = entity();
    const query0 = filters();
    const cals = calendars();
    const fields = titleFields();
    const onlyMine = mine();
    const userId = auth?.userId;
    return layers().filter((l) => !hidden().includes(l.entity)).map((layer) => ({
      id: layer.entity,
      events: (info, success, failure) => {
        const query = {
          ...(layer.entity === own ? Object.fromEntries(new URLSearchParams(query0)) : {}),
          cal_from: ymd(info.start),
          cal_to: addDays(ymd(info.end), -1),
        };
        loopar.call(layer.entity, "calendar", { query, freeze: false })
          .then((r) => {
            // The list already knows its own title fields; a layer's come with its rows.
            const meta = { titleFields: r?.titleFields || (layer.entity === own ? fields : []), states: r?.states || null };
            const rows = (r?.rows || []).filter((row) => !onlyMine || !layer.assignee || assignees(row[layer.assignee]).includes(String(userId)));
            success(rows.flatMap((row) => toEvents(row, layer, meta, cals, layer.color, query.cal_from, query.cal_to)));
          })
          .catch((e) => failure(e instanceof Error ? e : new Error(String(e?.message || e))));
      },
    }));
  });

  // Unscheduled tray: only for the list's own entity, when it stores plain dates
  // (an empty date_time is stored as "now", so those always have a date).
  const hasTray = () => !!main() && !main().time;
  let trayState: TrayData | null = null;
  const putTray = (t: TrayData | null) => { trayState = t; setTray(t); };
  const loadTray = (page = 1) => {
    if (!hasTray()) return;
    if (trayState) putTray({ ...trayState, loading: true });
    const query = { ...Object.fromEntries(new URLSearchParams(filters())), calendar: "unscheduled", page };
    loopar.call(entity(), "calendar", { query, freeze: false })
      .then((r) => putTray({
        rows: page > 1 ? [...(trayState?.rows || []), ...(r?.rows || [])] : r?.rows || [],
        total: r?.total ?? 0,
        page,
        loading: false,
      }))
      .catch(() => putTray({ rows: [], total: 0, page: 1, loading: false }));
  };
  createEffect(() => [hasTray(), filters(), entity()] as const, () => { untrack(loadTray); });

  const showTray = () => hasTray() && ((tray()?.total || 0) > 0 || draggingMain());
  const canMoveMain = (row: any) => !!main()?.editable && canOn(entity(), "update", row);

  const save = (layer: any, name: string, values: Record<string, any>, { onError, onDone }: Record<string, any> = {}) => {
    loopar.call(layer.entity, "update", {
      query: { name },
      body: values,
      freeze: false,
      success: () => onDone?.(),
      error: () => onError?.(),
    });
  };

  const onChange = (info) => {
    const { layer, row, recurring } = info.event.extendedProps;
    let values = null;
    try {
      values = valuesOf(recurring ? seriesAfter(info, layer, row) : info.event, layer, row);
    } catch (error) {
      // Never leave an event where it was dropped without having stored it.
      console.error("[calendar] could not read the new dates:", error);
    }
    if (!values) return info.revert();
    // A weekly series on chosen days moved to another weekday: its days move with it.
    if (recurring && layer.repeat?.days && frequencyOf(row, layer) === "weekly") {
      const shift = diffDays(dayOf(values[layer.start]), dayOf(row[layer.start]));
      if (shift % 7 !== 0) values[layer.repeat.days] = shiftWeekdays(row[layer.repeat.days], shift);
    }
    // The last day of a series moves with it, so the series keeps its length.
    if (recurring && layer.repeat?.until && dayOf(row[layer.repeat.until])) {
      const shift = diffDays(dayOf(values[layer.start]), dayOf(row[layer.start]));
      if (shift) values[layer.repeat.until] = addDays(dayOf(row[layer.repeat.until]), shift);
    }
    const store = () => save(layer, row.name, values, {
      onError: () => info.revert(),
      // Every repetition of a series moves with it: draw them again.
      onDone: () => (recurring ? refetch() : info.event.setExtendedProp("row", { ...row, ...values })),
    });
    // An event kept by another record (a meeting): moving it moves that record. Ask first.
    if (row.source === "Managed" && row.managed_by) {
      const what = `${__(row.managed_by)} ${row.managed_by_name || ""}`.trim();
      loopar.confirm(__("Reschedule {what}? Its event moves with it.", { what }), store, () => info.revert());
      return;
    }
    store();
  };

  // A tray card dropped on a day (or a time slot): the record starts there.
  const onDrop = (info) => {
    const name = info.draggedEl?.dataset?.unscheduled;
    const m = main();
    if (!name || !m) return;
    save(m, name, { [m.start]: info.dateStr.slice(0, 10) }, {
      onError: () => { refetch(); loadTray(); },
      onDone: () => { refetch(); loadTray(); },
    });
  };

  const insideTray = (e?: { clientX: number; clientY: number }) => {
    const rect = trayEl?.getBoundingClientRect();
    const x = e?.clientX, y = e?.clientY;
    return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  };

  // An event dropped on the tray loses its dates.
  const onDragStop = (info) => {
    const { layer, row } = info.event.extendedProps;
    setDraggingMain(false);
    setOverTray(false);
    if (!hasTray() || layer.entity !== entity() || !insideTray(info.jsEvent)) return;
    const values = { [layer.start]: null, ...(layer.end ? { [layer.end]: null } : {}) };
    info.event.remove();
    save(layer, row.name, values, { onError: () => { refetch(); loadTray(); }, onDone: () => loadTray() });
  };

  createEffect(draggingMain, (on) => {
    if (!on) return;
    const track = (e: PointerEvent) => setOverTray(insideTray(e));
    window.addEventListener("pointermove", track);
    return () => window.removeEventListener("pointermove", track);
  });

  // A picked slot opens the form of a new record, already on those dates.
  const onSelect = (info) => {
    calendar?.unselect();
    const t = target();
    if (!t) return;
    const params = new URLSearchParams();
    const from = info.startStr.slice(0, 10);
    const to = info.allDay ? addDays(info.endStr.slice(0, 10), -1) : info.endStr.slice(0, 10);

    if (!t.time) {
      params.set(t.start, from);
      if (t.end && to > from) params.set(t.end, to);
    } else if (info.allDay) {
      // A single day picked on the month grid is a visit that day, not a whole-day event.
      const wholeDay = !!t.allDay && (to > from || info.view.type !== "dayGridMonth");
      params.set(t.start, wholeDay ? `${from} 00:00:00` : `${from} 09:00:00`);
      if (wholeDay) {
        if (t.end) params.set(t.end, `${to} 00:00:00`);
        params.set(t.allDay, "1");
      }
    } else {
      params.set(t.start, stored(info.startStr));
      if (t.end) params.set(t.end, stored(info.endStr));
    }
    setOpened(`/desk/${t.entity}/create?${params.toString()}`);
  };

  // Saving (or closing) the form returns to the calendar, redrawn.
  const closeModal = () => { setOpened(null); refetch(); loadTray(); };

  const open = (layerEntity: string, name: string) => setOpened(`/desk/${layerEntity}/update?name=${encodeURIComponent(name)}`);

  const heightFor = (id: string) => (id.startsWith("timeGrid") ? "calc(100vh - 14rem)" : "auto");

  // The calendar is created once; its handlers read the latest state.
  onSettled(() => {
    const initialView = VIEWS.some(([id]) => id === view()) ? view() : "dayGridMonth";
    calendar = new Calendar(host, {
      plugins: PLUGINS,
      locales: LOCALES,
      locale: loopar.language || "en",
      firstDay: props.weekStart ?? 0,
      initialView,
      headerToolbar: false,
      height: heightFor(initialView),
      scrollTime: "07:00:00",
      nowIndicator: true,
      dayMaxEvents: 4,
      fixedWeekCount: false,
      eventSources: eventSources(),
      loading: (isLoading) => setLoading(isLoading),
      datesSet: (info) => setTitle(rangeTitle(info.view)),
      editable: true,
      droppable: hasTray(),
      selectable: !!target(),
      selectMirror: true,
      eventAllow: (span, event) => {
        const layer = event?.extendedProps?.layer;
        if (!layer) return true;
        // Plain dates stay whole days; timed records need an all-day switch to become one.
        return layer.time ? (!span.allDay || !!layer.allDay) : span.allDay;
      },
      eventDrop: onChange,
      eventResize: onChange,
      drop: onDrop,
      eventDragStart: (info) => setDraggingMain(info.event.extendedProps.layer?.entity === entity()),
      eventDragStop: onDragStop,
      select: onSelect,
      eventClick: (info) => {
        info.jsEvent?.preventDefault();
        const { layer, row } = info.event.extendedProps;
        open(layer.entity, row.name);
      },
    } as any);
    calendar.render();
    return () => {
      calendar?.destroy();
      calendar = null;
    };
  });

  // New sources (layers shown, filters, "Mine"): the calendar loads them again.
  createEffect(eventSources, (sources) => {
    if (!calendar) return;
    calendar.batchRendering(() => {
      calendar.getEventSources().forEach((source) => source.remove());
      sources.forEach((source) => calendar.addEventSource(source));
    });
  });
  createEffect(() => [hasTray(), !!target()] as const, ([droppable, selectable]) => {
    if (!calendar) return;
    calendar.setOption("droppable", droppable);
    calendar.setOption("selectable", selectable);
  });

  // Tray cards drag onto the calendar (FullCalendar's external dragging).
  createEffect(showTray, (on) => {
    if (!on || !trayEl) return;
    const draggable = new Draggable(trayEl, { itemSelector: "[data-unscheduled]" });
    return () => draggable.destroy();
  });

  const changeView = (id: string) => {
    setView(id);
    calendar?.changeView(id);
    calendar?.setOption("height", heightFor(id));
  };

  return (
    <div class="lp-calendar flex min-w-0 flex-col gap-3 pb-4 lg:flex-row lg:items-start">
      <div class="min-w-0 flex-1">
        <Toolbar
          api={api}
          title={title()}
          view={view()}
          onView={changeView}
          loading={loading()}
          layers={layers()}
          hidden={hidden()}
          mine={mine()}
          onMine={auth?.userId && layers().some((l) => l.assignee) ? () => setMineOnly(!mine()) : null}
          onToggleLayer={(name) => setHiddenLayers(hidden().includes(name) ? hidden().filter((n) => n !== name) : [...hidden(), name])}
        />
        <div class="overflow-hidden rounded-xl border bg-card">
          <div ref={host} />
        </div>
      </div>

      <Show when={showTray()}>
        <Tray
          ref={(el) => { trayEl = el; }}
          data={tray()}
          active={overTray()}
          titleFields={titleFields()}
          canDrag={canMoveMain}
          onOpen={(row) => open(entity(), row.name)}
          onMore={() => loadTray((tray()?.page || 1) + 1)}
        />
      </Show>

      <Show when={opened()}>
        <EntryModal initialPath={opened()} onClose={closeModal} onSaved={closeModal} />
      </Show>
    </div>
  );
}
