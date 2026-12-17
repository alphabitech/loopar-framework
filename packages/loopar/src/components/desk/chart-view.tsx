import { createEffect, createMemo, createSignal, For, Match, Switch } from "solid-js";
import loopar from "loopar";
import { CartesianChart, DonutChart } from "../charts/svg-chart";
import { formatNumber } from "./use-desk-element";
import { __ } from "@global/i18n";

export const CHART_PALETTE = [
  "var(--color-primary)",
  "#3B82F6",
  "#F59E0B",
  "#EC4899",
  "#14B8A6",
  "#8B5CF6",
  "#EF4444",
  "var(--color-muted-foreground)",
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Short axis label of a time bucket ('2026-10-25', '2026-10', '2026'). */
function bucketLabel(bucket?, grain?) {
  if (!grain) return bucket;
  if (grain === "year") return bucket;
  const [y, m, d] = bucket.split("-");
  if (grain === "month") return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
  return `${MONTHS[Number(m) - 1]} ${Number(d)}`;
}

function ChartTooltip(props: { label: any; value: any; format?: string }) {
  return (
    <div class="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <div class="mb-0.5 text-muted-foreground">{props.label}</div>
      <div class="font-semibold tabular-nums">{formatNumber(props.value, props.format)}</div>
    </div>
  );
}

/** Fetches a Dashboard Chart's series once per name. */
export function useChartData(chart: () => string | undefined, options: { designing: () => boolean }) {
  const [state, setState] = createSignal<{ loading: boolean; data: any }>(
    { loading: !options.designing() && !!chart(), data: null },
    { ownedWrite: true },
  );

  createEffect(
    () => (options.designing() ? null : chart()),
    (name) => {
      if (!name) return;
      let alive = true;
      setState((s) => ({ ...s, loading: true }));
      loopar.call("Dashboard Chart", "data", { query: { name }, freeze: false })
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

const SAMPLE = {
  type: "bar",
  labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  values: [4, 7, 5, 9, 6, 11, 8],
};

/**
 * Renders a chart series ({ type, labels, values, grain }).
 * `type` overrides the series' own type (the element can force one).
 */
export function ChartView(props: { data?: any; type?: string; height?: number; format?: string; loading?: boolean }) {
  const height = () => props.height ?? 260;
  const kind = () => props.type || props.data?.type || "bar";
  const rows = createMemo(() => (props.data?.labels || []).map((label, i) => ({
    label: bucketLabel(label, props.data.grain),
    full: label,
    value: props.data.values?.[i] ?? 0,
  })));
  const total = () => rows().reduce((a, r) => a + Number(r.value || 0), 0);
  const message = (text: string) => (
    <div class="flex items-center justify-center px-4 text-center text-sm text-muted-foreground" style={{ height: `${height()}px` }}>{text}</div>
  );
  const tooltip = (label, items, row) => <ChartTooltip label={row.full ?? label} value={items[0]?.value} format={props.format} />;

  return (
    <Switch>
      <Match when={props.loading}>{message("…")}</Match>
      <Match when={!props.data || props.data.issue}>{message(props.data?.issue || "No data")}</Match>
      <Match when={!rows().length}>{message(__("No data"))}</Match>
      <Match when={kind() === "donut"}>
        <div class="flex flex-col items-center gap-3 sm:flex-row" style={{ "min-height": `${height()}px` }}>
          <div class="flex w-full justify-center sm:w-1/2">
            <DonutChart data={rows()} valueKey="value" labelKey="label" colors={CHART_PALETTE} height={Math.min(height(), 240)} inner={0.68} tooltip={tooltip}>
              <span class="text-2xl font-semibold tabular-nums">{formatNumber(total(), props.format)}</span>
              <span class="text-xs text-muted-foreground">{__("Total")}</span>
            </DonutChart>
          </div>
          <ul class="w-full space-y-1.5 text-sm sm:w-1/2">
            <For each={rows()}>{(r, i) => (
              <li class="flex items-center gap-2">
                <span class="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: CHART_PALETTE[i() % CHART_PALETTE.length] }} />
                <span class="min-w-0 flex-1 truncate">{r.label}</span>
                <span class="tabular-nums text-muted-foreground">{formatNumber(r.value, props.format)}</span>
              </li>
            )}</For>
          </ul>
        </div>
      </Match>
      <Match when={true}>
        <CartesianChart
          data={rows()}
          xKey="label"
          height={height()}
          series={[{ key: "value", color: CHART_PALETTE[0], kind: kind() === "line" ? "line" : kind() === "area" ? "area" : "bar" }]}
          formatValue={(v) => formatNumber(v)}
          tooltip={tooltip}
        />
      </Match>
    </Switch>
  );
}

export { SAMPLE as SAMPLE_CHART };
