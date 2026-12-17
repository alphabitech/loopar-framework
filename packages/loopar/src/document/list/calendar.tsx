import { createEffect, createMemo, createSignal, lazy, Loading, onSettled, Show } from "solid-js";
import loopar from "loopar";
import { Loader2 } from "@@tools/icons";
import { useWorkspace } from "@workspace/workspace-context";
import { award } from "@context/permissions";
import { calendarOf } from "./views";
import { REPORT_PARAMS } from "@global/list-report";

/**
 * Calendar view of a list: the entity's records by date (global/calendar.ts
 * convention). The list of Events is the site's calendar: it also draws,
 * as layers, every other entity with date fields the user may see
 * (`Event/layers`). The calendar itself (calendar-board.tsx) loads on demand,
 * in the browser only.
 */

const CalendarBoard = lazy(() => import("./calendar-board"));
const EVENT = "Event";

const Spinner = () => (
  <div class="flex justify-center py-16"><Loader2 class="size-6 animate-spin text-muted-foreground" /></div>
);

/** 0 (Sunday) … 6: first day of the week where the user is. */
function localeWeekStart() {
  try {
    const locale = new Intl.Locale(navigator.language);
    const info = typeof (locale as any).getWeekInfo === "function" ? (locale as any).getWeekInfo() : (locale as any).weekInfo;
    return info?.firstDay ? info.firstDay % 7 : 0;
  } catch {
    return 0;
  }
}

type Site = { layers: any[]; calendars: any[] };

export function CalendarView(props: { ctrl: any }) {
  const Document = () => props.ctrl.Document;
  const entity = () => Document().Entity?.name;
  const calendar = () => calendarOf(Document());
  const readOnly = () => !!Document().Entity?.read_only;

  const titleFields = createMemo(() => String(Document().Entity?.title_fields || "").split(",").map((s) => s.trim()).filter(Boolean));

  // The list's own entity as a layer.
  const own = createMemo(() => {
    const c = calendar();
    return c ? { entity: entity(), ...c, editable: c.editable && !readOnly(), creatable: !readOnly() && award(entity(), "create") } : null;
  });

  // Browser only: the week start comes from the user's locale and the library is client code.
  const [weekStart, setWeekStart] = createSignal<number | null>(null, { ownedWrite: true });
  onSettled(() => { setWeekStart(localeWeekStart()); });

  // The Event list draws every layer of the site.
  const [site, setSite] = createSignal<Site | null>(null, { ownedWrite: true });
  createEffect(entity, (name) => {
    if (name !== EVENT) {
      setSite({ layers: [], calendars: [] });
      return;
    }
    let alive = true;
    loopar.call(EVENT, "layers", { freeze: false })
      .then((r) => alive && setSite({ layers: Array.isArray(r?.layers) ? r.layers : [], calendars: Array.isArray(r?.calendars) ? r.calendars : [] }))
      .catch(() => alive && setSite({ layers: [], calendars: [] }));
    return () => { alive = false; };
  });

  const layers = createMemo(() => {
    if (!own()) return [];
    const others = (site()?.layers || []).filter((l) => l.entity !== entity());
    return [own(), ...others];
  });

  // The list's filters live in the URL: the calendar applies the same ones.
  const workspace = useWorkspace();
  const filters = createMemo(() => {
    const params = new URLSearchParams(String(workspace.pathname || "").split("?")[1] || "");
    ["page", "sort", ...REPORT_PARAMS].forEach((k) => params.delete(k));
    return params.toString();
  });

  return (
    <Show when={own()}>
      <Show when={weekStart() !== null && site()} fallback={<Spinner />}>
        <Loading fallback={<Spinner />}>
          <CalendarBoard
            entity={entity()}
            layers={layers()}
            calendars={site().calendars}
            filters={filters()}
            titleFields={titleFields()}
            weekStart={weekStart()}
          />
        </Loading>
      </Show>
    </Show>
  );
}
