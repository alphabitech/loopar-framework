import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import loopar from "loopar";
import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { PencilIcon, ExternalLinkIcon } from "@@tools/icons";
import { ChartView, useChartData } from "./chart-view";
import { formatNumber } from "./use-desk-element";
import { __ } from "@global/i18n";

/** Item width on a 12-column grid (full width on phones). Static classes for Tailwind. */
const SPAN = {
  3: "md:col-span-6 xl:col-span-3",
  4: "md:col-span-6 xl:col-span-4",
  6: "md:col-span-6",
  8: "md:col-span-12 xl:col-span-8",
  12: "md:col-span-12",
};

export const parseItems = (value?) => {
  const rows = Array.isArray(value) ? value : loopar.utils.JSONparse(value, []);
  return Array.isArray(rows) ? rows : [];
};

function useItemData(dashboard: () => string, item: Record<string, any>) {
  const [state, setState] = createSignal<{ loading: boolean; data: any }>({ loading: true, data: null }, { ownedWrite: true });

  createEffect(
    () => (dashboard() && item.name ? [dashboard(), item.name] as const : null),
    (key) => {
      if (!key) return;
      let alive = true;
      loopar.call("Dashboard", "itemData", { query: { name: key[0], item: key[1] }, freeze: false })
        .then((data) => alive && setState({ loading: false, data: data || {} }))
        .catch((e) => alive && setState({ loading: false, data: { issue: e?.message || "Could not load" } }));
      return () => { alive = false; };
    },
  );

  return {
    get loading() { return state().loading; },
    get data() { return state().data; },
  };
}

function NumberItem(props: { dashboard: string; item: Record<string, any> }) {
  const state = useItemData(() => props.dashboard, props.item);

  return (
    <Show when={!state.data?.denied}>
      <div class="flex h-full flex-col justify-between rounded-xl border bg-card p-4">
        <span class="text-sm font-medium text-muted-foreground">{props.item.label || props.item.entity}</span>
        <span class="mt-2 text-3xl font-semibold tabular-nums" title={state.data?.issue || undefined}>
          {props.item.prefix}{state.loading ? "…" : state.data?.issue ? "—" : formatNumber(state.data?.value, props.item.format)}
        </span>
      </div>
    </Show>
  );
}

function ChartItem(props: { item: Record<string, any> }) {
  const chart = useChartData(() => props.item.chart, { designing: () => false });

  return (
    <Show when={!chart.data?.denied}>
      <div class="h-full rounded-xl border bg-card p-4">
        <div class="mb-3 font-semibold">{props.item.label || chart.data?.label || props.item.chart}</div>
        <ChartView data={chart.data} loading={chart.loading} height={240} />
      </div>
    </Show>
  );
}

/**
 * A dashboard's items on a 12-column grid. `link` adds a header button:
 * "edit" (the dashboard's own page) or "open" (embedded in a Desk Page).
 */
export function DashboardBoard(props: { name?: string; description?: string | null; items?: any; link?: "edit" | "open" | null; title?: string }) {
  const items = createMemo(() => parseItems(props.items));
  const link = () => (props.link === undefined ? "edit" : props.link);
  // link: "edit" | "open" | null (the dashboard page has Edit in its AppBar).
  const href = () => props.name && link() && (link() === "edit"
    ? `/desk/Dashboard/update?name=${encodeURIComponent(props.name)}`
    : `/desk/Dashboard/view?name=${encodeURIComponent(props.name)}`);

  return (
    <div class="flex w-full flex-col gap-4">
      <Show when={props.title || props.description || href()}>
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <Show when={props.title}><h3 class="truncate font-semibold">{props.title}</h3></Show>
            <Show when={props.description}><p class="text-sm text-muted-foreground">{props.description}</p></Show>
          </div>
          <Show when={href()}>
            <Link variant="secondary" to={href()}>
              <Show when={link() === "edit"} fallback={<><ExternalLinkIcon class="mr-1 h-4 w-4" /> {__("Open")}</>}>
                <PencilIcon class="mr-1 h-4 w-4" /> {__("Edit")}
              </Show>
            </Link>
          </Show>
        </div>
      </Show>

      <Show
        when={items().length}
        fallback={
          <div class="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            {__("This dashboard has no items yet. Edit it to add charts and numbers.")}
          </div>
        }
      >
        <div class="grid grid-cols-1 gap-4 md:grid-cols-12">
          <For each={items()}>{(item) => (
            <div class={cn("min-w-0", SPAN[item.width] || SPAN[6])}>
              <Show when={item.item_type === "number"} fallback={<ChartItem item={item} />}>
                <NumberItem dashboard={props.name} item={item} />
              </Show>
            </div>
          )}</For>
        </div>
      </Show>
    </div>
  );
}
