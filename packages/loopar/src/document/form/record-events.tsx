import { createEffect, createSignal, For, onSettled, Show, untrack } from "solid-js";
import loopar from "loopar";
import { Link } from "@link";
import { CalendarPlusIcon, Loader2, MapPinIcon } from "@@tools/icons";
import { award } from "@context/permissions";
import { __ } from "@global/i18n";

/**
 * Calendar events of a record: any saved record of a business entity can be
 * scheduled ("Schedule" in its form's bar creates an Event related to it),
 * and its form lists the events it already has (`Event/of`).
 */

const EVENT = "Event";
const CHANGED = "loopar:record-events";
const OWN = new Set([EVENT, "Calendar"]);

/** `{ document, documentName, title }` when the open record can have events, else null. */
export function eventTarget(Document?) {
  const Entity: Record<string, any> = Document?.Entity || {};
  const name = Document?.name || Document?.data?.name;
  if (Document?.meta?.action !== "update" || Document?.isNew || !name) return null;
  if (!Entity.name || OWN.has(Entity.name) || Entity.is_single || Entity.is_builder) return null;
  // Business records keep a history; settings, builders and system lists don't get events.
  if (!loopar.utils.trueValue(Entity.enable_history)) return null;

  const titleField = String(Entity.title_fields || "").split(",").map((f) => f.trim()).find(Boolean);
  const title = String((titleField && Document.data?.[titleField]) || name);
  return { document: Entity.name, documentName: String(name), title };
}

/** "Schedule" action of a record's form: a new Event related to it, in a modal. */
export function ScheduleAction(props: { Document: any }) {
  const target = () => eventTarget(props.Document);
  const params = () => new URLSearchParams({ document: target().document, document_name: target().documentName, title: target().title.slice(0, 200) });
  return (
    <Show when={target() && award(EVENT, "create")}>
      <Link
        to={`/desk/${EVENT}/create?${params().toString()}`}
        inModal
        variant="secondary"
        class="px-2"
        title={__("Schedule")}
        onSaved={() => window.dispatchEvent(new CustomEvent(CHANGED))}
      >
        <CalendarPlusIcon />
        <span class="lp-menu-label pl-1">{__("Schedule")}</span>
      </Link>
    </Show>
  );
}

const when = (event?) => {
  const start = new Date(String(event.starts_at).replace(" ", "T"));
  if (isNaN(start.getTime())) return "";
  const day: Intl.DateTimeFormatOptions = { weekday: "short", year: "numeric", month: "short", day: "numeric" };
  if (event.all_day) return start.toLocaleDateString(loopar.language || undefined, day);
  return start.toLocaleString(loopar.language || undefined, { ...day, hour: "numeric", minute: "2-digit" });
};

/** The events of the open record, soonest first. Draws nothing while it has none. */
export function RecordEvents(props: { ctrl: any }) {
  const target = () => eventTarget(props.ctrl.Document);
  const [state, setState] = createSignal({ loading: false, events: [] as any[] });
  const [version, setVersion] = createSignal(0);
  const reload = () => setVersion((v) => v + 1);

  onSettled(() => {
    window.addEventListener(CHANGED, reload);
    return () => window.removeEventListener(CHANGED, reload);
  });

  createEffect(
    () => ({ document: target()?.document, documentName: target()?.documentName, version: version() }),
    ({ document, documentName }) => {
      if (!document || !documentName || !untrack(() => award(EVENT, "of"))) return;
      let alive = true;
      loopar.call(EVENT, "of", {
        query: { document, document_name: documentName },
        freeze: false,
        notifyError: false,
        success: (r?) => alive && setState({ loading: false, events: Array.isArray(r?.events) ? r.events : [] }),
        error: () => alive && setState({ loading: false, events: [] }),
      });
      return () => { alive = false; };
    },
  );

  return (
    <Show when={target() && state().events.length > 0}>
      <div class="mb-4 w-full rounded-xl border bg-card">
        <div class="flex items-center gap-2 border-b px-4 py-3">
          <span class="font-semibold">{__("Events")}</span>
          <span class="text-xs text-muted-foreground">{state().events.length}</span>
          <Show when={state().loading}><Loader2 class="size-4 animate-spin text-muted-foreground" /></Show>
        </div>
        <ul class="divide-y">
          <For each={state().events}>
            {(event) => (
              <li class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                <Link
                  to={`/desk/${EVENT}/update?name=${encodeURIComponent(event.name)}`}
                  inModal
                  bare
                  onSaved={reload}
                  class="font-medium text-foreground hover:underline"
                >
                  {event.title}
                </Link>
                <span class="text-muted-foreground">{when(event)}</span>
                <Show when={event.location}>
                  <span class="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPinIcon class="size-3.5" /> {event.location}
                  </span>
                </Show>
                <Show when={event.calendar}>
                  <span class="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{event.calendar}</span>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </div>
    </Show>
  );
}
