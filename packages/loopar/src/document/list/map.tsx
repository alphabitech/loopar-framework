import { createEffect, createMemo, createSignal, Show } from "solid-js";
import loopar, { useRealtime } from "loopar";
import { Loader2, MapPinOffIcon, NavigationIcon, XIcon } from "@@tools/icons";
import { Link } from "@link";
import { Button } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { EntryModal } from "@loopar/entry-modal-host";
import { useWorkspace } from "@workspace/workspace-context";
import { useViewOptions } from "@loopar/document";
import { canOn } from "@context/permissions";
import { useTable } from "@@table/table-context";
import { TableSearch } from "@@table/TableSearch";
import { ListFilters } from "@@table/ListFilters";
import { recordLink } from "@@table/record-link";
import { queryOf } from "@@table/list-url";
import { MapView } from "@@maps";
import { STATE_COLORS } from "../form/workflow-bar";
import { REPORT_PARAMS } from "@global/list-report";
import { addressText, coordinatesOf } from "@global/geo";
import { formatNumber } from "@global/format";
import { __ } from "@global/i18n";
import { geoOf } from "./views";

/**
 * Map view for entities with a place (global/geo.ts): the list's records
 * where they are, with the list's search and filters (`{Entity}/map`).
 * Places that overlap are grouped until the map is close enough to tell
 * them apart. Clicking one shows what it is; from there the record opens in
 * a modal, without leaving the map. Records without coordinates are counted,
 * not drawn.
 */

const WORLD = { latitude: 20, longitude: 0 };
const blank = (value?) => value === null || value === undefined || value === "";
const directionsUrl = (point?) => `https://www.google.com/maps/dir/?api=1&destination=${point.latitude},${point.longitude}`;

type MapState = { loading: boolean; data: any; issue: string | null };

export function MapListView(props: { ctrl: any }) {
  const Document = () => props.ctrl.Document;
  const Entity = () => Document().Entity;
  const entity = () => Entity()?.name;
  const geo = () => geoOf(Document());
  const workspace = useWorkspace();
  const table = useTable();
  const options = useViewOptions();
  const portal = () => workspace.workspace === "portal";

  const [state, setState] = createSignal<MapState>({ loading: true, data: null, issue: null }, { ownedWrite: true });
  const [tick, setTick] = createSignal(0, { ownedWrite: true });
  const [selected, setSelected] = createSignal<string | null>(null, { ownedWrite: true });
  const [opened, setOpened] = createSignal<string | null>(null, { ownedWrite: true });

  // The list's filters live in the URL: the map applies the same ones.
  const filters = createMemo(() => {
    const params = queryOf(workspace.pathname);
    ["page", "sort", "preloaded", "workspace", ...REPORT_PARAMS].forEach((key) => params.delete(key));
    return params.toString();
  });

  const reload = () => setTick((n) => n + 1);
  useRealtime(() => (entity() ? `${entity()}.changed` : null), reload);

  createEffect(
    () => [entity(), filters(), tick()] as const,
    ([name, query]) => {
      let alive = true;
      setState((s) => ({ ...s, loading: true }));
      loopar.call(name, "map", { query: Object.fromEntries(new URLSearchParams(query)), freeze: false })
        .then((data) => alive && setState({ loading: false, data, issue: null }))
        .catch((e) => alive && setState({ loading: false, data: null, issue: e?.message || String(e) }));
      return () => { alive = false; };
    },
  );

  const data = () => state().data;
  const places = createMemo(() => {
    const d = data();
    if (!d) return { points: [], byName: {} as Record<string, any> };
    const byName: Record<string, any> = {};
    const points = [];
    for (const row of d.rows || []) {
      const at = coordinatesOf(row[d.latitude], row[d.longitude]);
      if (!at) continue;
      byName[row.name] = row;
      points.push({ id: row.name, ...at });
    }
    return { points, byName };
  });

  const row = () => (selected() ? places().byName[selected()] : null);
  createEffect(() => [selected(), row()] as const, ([sel, r]) => { if (sel && !r) setSelected(null); });

  const titleOf = (r: any) => (data()?.titleFields || []).map((f) => r.__titles__?.[f] ?? r[f]).filter((v) => !blank(v)).join(" ") || r.name;
  const closeModal = () => { setOpened(null); reload(); };
  const open = (r: any) => setOpened(`/desk/${entity()}/update?name=${encodeURIComponent(r.name)}`);
  const editable = (r: any) => !portal() && !Entity().read_only && canOn(entity(), "update", r);
  const stateOf = (r: any) => (data()?.state ? r[data().state.field] : null);
  const unplaced = () => data()?.unplaced || 0;

  return (
    <Show when={geo()}>
      <div class="flex flex-col gap-3">
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1"><Show when={options.hasSearchForm ?? true}><TableSearch onChange={table.search} /></Show></div>
          <ListFilters />
        </div>

        <Show when={data()?.truncated}>
          <div class="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            {__("This map has more records than it can show ({0}). Add filters to see the rest.", [formatNumber(places().points.length)])}
          </div>
        </Show>

        <Show
          when={!state().issue}
          fallback={<div class="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{state().issue}</div>}
        >
          <div class={cn("relative h-[65vh] min-h-96 w-full overflow-hidden rounded-xl border", state().loading && data() && "opacity-80")}>
            <Show
              when={data()}
              fallback={<div class="flex h-full items-center justify-center bg-muted/40"><Loader2 class="size-6 animate-spin text-muted-foreground" /></div>}
            >
              <MapView center={WORLD} zoom={1} points={places().points} selected={selected()} onSelect={setSelected} />
            </Show>

            <Show when={data() && places().points.length === 0}>
              <div class="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
                <div class="flex items-center gap-2 rounded-full border bg-popover px-4 py-2 text-sm text-muted-foreground shadow">
                  <MapPinOffIcon class="size-4" />
                  {unplaced() ? __("None of these records has a place on the map yet.") : __("No records match these filters.")}
                </div>
              </div>
            </Show>

            <Show when={row()}>
              {(r) => (
                <div class="absolute inset-x-3 bottom-8 mx-auto flex max-w-md items-start gap-3 rounded-xl border bg-popover p-3 text-popover-foreground shadow-lg">
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-semibold">{titleOf(r())}</p>
                    <Show when={titleOf(r()) !== r().name}><p class="truncate text-xs text-muted-foreground">{r().name}</p></Show>
                    <Show when={addressText(r(), data().address)}><p class="mt-1 text-xs text-muted-foreground">{addressText(r(), data().address)}</p></Show>
                    <Show when={!blank(stateOf(r()))}>
                      <span class={cn("mt-2 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        STATE_COLORS[data().state.colors[stateOf(r())]] || STATE_COLORS.gray)}>
                        <span class="size-1.5 rounded-full bg-current" />{stateOf(r())}
                      </span>
                    </Show>
                    <div class="mt-2 flex items-center gap-3">
                      <Show
                        when={editable(r())}
                        fallback={<Link to={recordLink(Entity(), r().name, r(), { portal: portal() })} renderOnRestrict={true} class="text-sm text-primary hover:underline">{__("Open")}</Link>}
                      >
                        <Button type="button" size="sm" onClick={() => open(r())}>{__("Open")}</Button>
                      </Show>
                      <a class="inline-flex items-center gap-1 text-xs text-primary hover:underline" href={directionsUrl(coordinatesOf(r()[data().latitude], r()[data().longitude]))} target="_blank" rel="noopener noreferrer">
                        <NavigationIcon class="size-3.5" />{__("Directions")}
                      </a>
                    </div>
                  </div>
                  <Button type="button" variant="ghost" class="size-7 shrink-0 p-0" onClick={() => setSelected(null)} aria-label={__("Close")}>
                    <XIcon />
                  </Button>
                </div>
              )}
            </Show>
          </div>
        </Show>

        <Show when={data()}>
          <p class="text-xs text-muted-foreground">
            {__("{0} on the map", [formatNumber(places().points.length)])}
            {unplaced() > 0 ? ` · ${__("{0} without a place", [formatNumber(unplaced())])}` : ""}
          </p>
        </Show>

        <Show when={opened()}>
          <EntryModal initialPath={opened()} onClose={closeModal} onSaved={closeModal} />
        </Show>
      </div>
    </Show>
  );
}
