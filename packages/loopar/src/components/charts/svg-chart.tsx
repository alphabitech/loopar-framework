import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";

/**
 * Small SVG charts: a cartesian chart (bars, lines, areas — vertical or
 * horizontal bars) and a donut. Rendered on the server at a default width,
 * then sized to their container.
 */

export type Series = {
  key: string;
  name?: string;
  color?: string;
  kind?: "bar" | "line" | "area";
  dashed?: boolean;
  /** Per-row color of a bar series. */
  colorOf?: (row: Record<string, any>, index: number) => string;
};

export type TooltipItem = { name: string; value: any; color: string };
export type TooltipRender = (label: any, items: TooltipItem[], row: Record<string, any>) => JSX.Element;

type CartesianProps = {
  data: Record<string, any>[];
  /** Key of the category (x for vertical charts, y for horizontal bars). */
  xKey: string;
  series: Series[];
  height?: number;
  /** "horizontal" draws bars left to right, categories down the y axis. */
  layout?: "vertical" | "horizontal";
  formatValue?: (v: number) => string;
  formatLabel?: (v: any) => string;
  tooltip?: TooltipRender;
  legend?: boolean;
  grid?: boolean;
  /** Width of the category axis in horizontal layout. */
  categoryWidth?: number;
};

const AXIS = "var(--color-muted-foreground)";
const GRID = "var(--color-border)";

/** Width of the element, kept current. */
function useWidth(fallback = 600) {
  const [width, setWidth] = createSignal(fallback, { ownedWrite: true });
  let el: HTMLElement | undefined;
  onSettled(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    setWidth(el.clientWidth || fallback);
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(1, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  });
  return { width, ref: (node: HTMLElement) => (el = node) };
}

/** Round axis ticks from 0 to just above `max`. */
function niceTicks(max: number, count = 4) {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(Number(v.toFixed(10)));
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

const defaultFormat = (v: number) => (Math.abs(v) >= 1000 ? Intl.NumberFormat(undefined, { notation: "compact" }).format(v) : String(v));

function Tooltip(props: { x: number; y: number; width: number; children: JSX.Element }) {
  return (
    <div
      class="pointer-events-none absolute z-10"
      style={{
        left: `${props.x}px`,
        top: `${props.y}px`,
        transform: `translate(${props.x > props.width / 2 ? "calc(-100% - 12px)" : "12px"}, -50%)`,
      }}
    >
      {props.children}
    </div>
  );
}

function DefaultTooltip(props: { label: any; items: TooltipItem[]; format: (v: number) => string }) {
  return (
    <div class="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <div class="mb-0.5 text-muted-foreground">{props.label}</div>
      <For each={props.items}>{(item) => (
        <div class="flex items-center gap-2">
          <span class="size-2 rounded-sm" style={{ background: item.color }} />
          <Show when={props.items.length > 1}><span class="text-muted-foreground">{item.name}</span></Show>
          <span class="font-semibold tabular-nums">{props.format(Number(item.value) || 0)}</span>
        </div>
      )}</For>
    </div>
  );
}

function Legend(props: { series: Series[] }) {
  return (
    <div class="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
      <For each={props.series}>{(s) => (
        <span class="flex items-center gap-1.5">
          <span class="h-2 w-3 rounded-sm" style={{ background: s.color }} />
          {s.name || s.key}
        </span>
      )}</For>
    </div>
  );
}

export function CartesianChart(props: CartesianProps) {
  const { width, ref } = useWidth();
  const [hover, setHover] = createSignal<number | null>(null, { ownedWrite: true });
  const height = () => props.height ?? 260;
  const horizontal = () => props.layout === "horizontal";
  const format = () => props.formatValue ?? defaultFormat;
  const label = (row: Record<string, any>) => (props.formatLabel ? props.formatLabel(row[props.xKey]) : row[props.xKey]);

  const margin = () => (horizontal()
    ? { top: 4, right: 12, bottom: 20, left: props.categoryWidth ?? 90 }
    : { top: 8, right: 8, bottom: 24, left: 44 });

  const max = createMemo(() => Math.max(0, ...props.data.flatMap((row) => props.series.map((s) => Number(row[s.key]) || 0))));
  const ticks = createMemo(() => niceTicks(max()));
  const top = () => ticks()[ticks().length - 1] || 1;

  const plotW = () => Math.max(1, width() - margin().left - margin().right);
  const plotH = () => Math.max(1, height() - margin().top - margin().bottom);
  const band = () => (horizontal() ? plotH() : plotW()) / Math.max(1, props.data.length);
  const bars = () => props.series.filter((s) => (s.kind ?? "bar") === "bar");

  // Value → pixel along the value axis; category index → band start.
  const valuePos = (v: number) => (horizontal() ? (v / top()) * plotW() : plotH() - (v / top()) * plotH());
  const center = (i: number) => i * band() + band() / 2;

  const linePath = (s: Series, area = false) => {
    const points = props.data.map((row, i) => `${center(i)},${valuePos(Number(row[s.key]) || 0)}`);
    if (!points.length) return "";
    const line = `M${points.join("L")}`;
    return area ? `${line}L${center(props.data.length - 1)},${plotH()}L${center(0)},${plotH()}Z` : line;
  };

  // Show at most one category label every `step` so they don't overlap.
  const labelStep = () => Math.max(1, Math.ceil(props.data.length / Math.max(1, Math.floor((horizontal() ? plotH() / 18 : plotW() / 56)))));

  const onMove = (e: PointerEvent) => {
    const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
    const pos = horizontal() ? e.clientY - rect.top - margin().top : e.clientX - rect.left - margin().left;
    const i = Math.floor(pos / band());
    setHover(i >= 0 && i < props.data.length ? i : null);
  };

  const tooltipItems = (row: Record<string, any>, i: number): TooltipItem[] =>
    props.series.map((s) => ({ name: s.name || s.key, value: row[s.key], color: s.colorOf?.(row, i) ?? s.color ?? AXIS }));

  return (
    <div ref={ref} class="relative w-full">
      <svg width={width()} height={height()} class="block overflow-visible" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <g transform={`translate(${margin().left},${margin().top})`}>
          {/* Value grid and ticks */}
          <For each={ticks()}>{(t) => (
            <Show
              when={horizontal()}
              fallback={
                <g>
                  <Show when={props.grid !== false}><line x1={0} x2={plotW()} y1={valuePos(t)} y2={valuePos(t)} stroke={GRID} /></Show>
                  <text x={-8} y={valuePos(t)} dy="0.32em" text-anchor="end" font-size="12" fill={AXIS}>{format()(t)}</text>
                </g>
              }
            >
              <g>
                <Show when={props.grid !== false}><line y1={0} y2={plotH()} x1={valuePos(t)} x2={valuePos(t)} stroke={GRID} /></Show>
                <text y={plotH() + 14} x={valuePos(t)} text-anchor="middle" font-size="12" fill={AXIS}>{format()(t)}</text>
              </g>
            </Show>
          )}</For>

          {/* Hover band */}
          <Show when={hover() !== null}>
            <rect
              x={horizontal() ? 0 : hover()! * band()}
              y={horizontal() ? hover()! * band() : 0}
              width={horizontal() ? plotW() : band()}
              height={horizontal() ? band() : plotH()}
              fill="var(--color-secondary)"
              opacity="0.4"
            />
          </Show>

          {/* Category labels */}
          {/* By position: a reload brings fresh objects for the same categories. */}
          <For each={props.data} keyed={false}>{(row, i) => (
            <Show when={i % labelStep() === 0}>
              <Show
                when={horizontal()}
                fallback={<text x={center(i)} y={plotH() + 16} text-anchor="middle" font-size="12" fill={AXIS}>{label(row())}</text>}
              >
                <text x={-8} y={center(i)} dy="0.32em" text-anchor="end" font-size="12" fill={AXIS}>{label(row())}</text>
              </Show>
            </Show>
          )}</For>

          {/* Bars, grouped side by side */}
          <For each={bars()}>{(s, si) => (
            <For each={props.data} keyed={false}>{(row, i) => {
              const size = () => Math.min(48, (band() * 0.7) / bars().length);
              const offset = () => i * band() + (band() - size() * bars().length) / 2 + si() * size();
              const v = () => Number(row()[s.key]) || 0;
              const fill = () => s.colorOf?.(row(), i) ?? s.color ?? AXIS;
              return (
                <Show
                  when={horizontal()}
                  fallback={<rect x={offset()} y={valuePos(v())} width={size()} height={Math.max(0, plotH() - valuePos(v()))} rx={3} fill={fill()} />}
                >
                  <rect x={0} y={offset()} width={Math.max(0, valuePos(v()))} height={size()} rx={3} fill={fill()} />
                </Show>
              );
            }}</For>
          )}</For>

          {/* Lines and areas */}
          <For each={props.series.filter((s) => s.kind === "line" || s.kind === "area")}>{(s) => (
            <g>
              <Show when={s.kind === "area"}><path d={linePath(s, true)} fill={s.color} fill-opacity="0.15" /></Show>
              <path d={linePath(s)} fill="none" stroke={s.color} stroke-width="2" stroke-dasharray={s.dashed ? "4 2" : undefined} />
              <Show when={hover() !== null}>
                <circle cx={center(hover()!)} cy={valuePos(Number(props.data[hover()!]?.[s.key]) || 0)} r={4} fill={s.color} />
              </Show>
            </g>
          )}</For>
        </g>
      </svg>
      <Show when={hover() !== null && props.data[hover()!]}>
        {(row) => (
          <Tooltip
            width={width()}
            x={horizontal() ? margin().left + plotW() / 2 : margin().left + center(hover()!)}
            y={horizontal() ? margin().top + center(hover()!) : margin().top + plotH() / 3}
          >
            {props.tooltip
              ? props.tooltip(label(row()), tooltipItems(row(), hover()!), row())
              : <DefaultTooltip label={row()[props.xKey]} items={tooltipItems(row(), hover()!)} format={format()} />}
          </Tooltip>
        )}
      </Show>
      <Show when={props.legend}><Legend series={props.series} /></Show>
    </div>
  );
}

type DonutProps = {
  data: Record<string, any>[];
  valueKey: string;
  labelKey: string;
  colors: string[];
  height?: number;
  /** Inner radius as a fraction of the outer one (0 = pie). */
  inner?: number;
  formatValue?: (v: number) => string;
  tooltip?: TooltipRender;
  legend?: boolean;
  /** Content in the hole. */
  children?: JSX.Element;
};

export function DonutChart(props: DonutProps) {
  const [hover, setHover] = createSignal<number | null>(null, { ownedWrite: true });
  const size = () => props.height ?? 180;
  const format = () => props.formatValue ?? defaultFormat;
  const total = () => props.data.reduce((a, r) => a + (Number(r[props.valueKey]) || 0), 0);
  const color = (i: number) => props.colors[i % props.colors.length];

  const arcs = createMemo(() => {
    const r = size() / 2 * 0.85;
    const ri = r * (props.inner ?? 0.68);
    const c = size() / 2;
    const gap = props.data.length > 1 ? 0.02 : 0;
    let angle = -Math.PI / 2;
    return props.data.map((row) => {
      const share = total() ? (Number(row[props.valueKey]) || 0) / total() : 0;
      const start = angle + gap / 2;
      const end = angle + share * Math.PI * 2 - gap / 2;
      angle += share * Math.PI * 2;
      if (end <= start) return "";
      const large = end - start > Math.PI ? 1 : 0;
      const p = (rad: number, a: number) => `${c + rad * Math.cos(a)},${c + rad * Math.sin(a)}`;
      // A full circle can't be one arc: split it in two.
      if (share >= 0.9999) {
        return `M${p(r, -Math.PI / 2)}A${r},${r} 0 1 1 ${p(r, Math.PI / 2)}A${r},${r} 0 1 1 ${p(r, -Math.PI / 2)}`
          + (ri ? `M${p(ri, -Math.PI / 2)}A${ri},${ri} 0 1 0 ${p(ri, Math.PI / 2)}A${ri},${ri} 0 1 0 ${p(ri, -Math.PI / 2)}` : "") + "Z";
      }
      return ri
        ? `M${p(r, start)}A${r},${r} 0 ${large} 1 ${p(r, end)}L${p(ri, end)}A${ri},${ri} 0 ${large} 0 ${p(ri, start)}Z`
        : `M${c},${c}L${p(r, start)}A${r},${r} 0 ${large} 1 ${p(r, end)}Z`;
    });
  });

  return (
    <div class="flex w-full flex-col items-center">
      <div class="relative" style={{ width: `${size()}px`, height: `${size()}px` }}>
        <svg width={size()} height={size()} fill-rule="evenodd">
          <For each={arcs()}>{(d, i) => (
            <path
              d={d}
              fill={color(i())}
              opacity={hover() === null || hover() === i() ? 1 : 0.55}
              onPointerEnter={() => setHover(i())}
              onPointerLeave={() => setHover(null)}
            />
          )}</For>
        </svg>
        <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">{props.children}</div>
        <Show when={hover() !== null && props.data[hover()!]}>
          {(row) => (
            <Tooltip width={size()} x={size() / 2} y={size() / 2}>
              {props.tooltip
                ? props.tooltip(row()[props.labelKey], [{ name: row()[props.labelKey], value: row()[props.valueKey], color: color(hover()!) }], row())
                : <DefaultTooltip label={row()[props.labelKey]} items={[{ name: row()[props.labelKey], value: row()[props.valueKey], color: color(hover()!) }]} format={format()} />}
            </Tooltip>
          )}
        </Show>
      </div>
      <Show when={props.legend}>
        <Legend series={props.data.map((row, i) => ({ key: String(row[props.labelKey]), color: color(i) }))} />
      </Show>
    </div>
  );
}
