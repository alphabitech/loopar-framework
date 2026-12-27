import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import loopar from "loopar";
import { ArrowDownRightIcon, ArrowUpRightIcon, LockIcon } from "lucide-react";
import { Link } from "@link";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { changeOf } from "@global/report-spec";
import { regional, safeLocale } from "@global/format";
import { parseFilterKey } from "@global/list-filters";
import { formatValue, groupFilter, groupText } from "@loopar/document/list/report-format";
import type { Plot } from "./report-plot";

/**
 * A data report as people read it: its figures, its chart and its table. The
 * same in its own page, in a dashboard and in the assistant's conversation.
 */

const ReportPlot = lazy(() => import("./report-plot"));

type Values = Record<string, number | null>;
export interface ReportRow { keys: string[]; labels: (string | null)[]; values: Values; before?: Values }
export interface Result {
  entity: string;
  groups: { field: string; label: string; grain: string | null; kind: string }[];
  values: { key: string; label: string; format: string }[];
  rows: ReportRow[];
  rest?: ReportRow & { count: number };
  totals: ReportRow;
  period: { field: string; range: string; now: { from: string; to: string } | null; before: { from: string; to: string } | null; compare: string | null } | null;
  chart: string;
  groupCount: number;
  incomplete: boolean;
  own?: string[];
  list?: { entity: string; params: Record<string, string> };
  denied?: string[];
  issue?: string;
}

const MAX_POINTS = 40;
const MAX_TIME_POINTS = 400;
const MAX_SERIES = 7;

const textOf = (r: Result, row: ReportRow, i: number) => groupText(r.groups[i], row.keys[i], row.labels[i]) ?? __("(empty)");

/** The points of the chart: a second group, or the period before, is another series. */
export function plotOf(r: Result): Plot | null {
  const [value] = r.values;
  if (!r.groups.length || !r.rows.length || !value) return null;
  const { format } = value;

  if (r.groups.length === 2) {
    const sizes = new Map<string, { label: string; size: number }>();
    for (const row of r.rows) {
      const s = sizes.get(row.keys[1]) ?? { label: textOf(r, row, 1), size: 0 };
      s.size += Math.abs(Number(row.values[value.key]) || 0);
      sizes.set(row.keys[1], s);
    }
    const all = [...sizes].sort((a, b) => b[1].size - a[1].size);
    const kept = all.slice(0, all.length > MAX_SERIES ? MAX_SERIES - 1 : MAX_SERIES);
    const place = new Map(kept.map(([key], i) => [key, `s${i}`]));
    const points = new Map<string, any>();
    for (const row of r.rows) {
      const p = points.get(row.keys[0]) ?? { label: textOf(r, row, 0) };
      const s = place.get(row.keys[1]) ?? "others";
      p[s] = (p[s] ?? 0) + (Number(row.values[value.key]) || 0);
      points.set(row.keys[0], p);
    }
    const list = [...points.entries()];
    if (r.groups[0].grain) list.sort(([a], [b]) => (a < b ? -1 : 1));
    return {
      points: list.slice(0, r.groups[0].grain ? MAX_TIME_POINTS : MAX_POINTS).map(([, p]) => p), format, stacked: true,
      series: [...kept.map(([, s], i) => ({ key: `s${i}`, label: s.label })), ...(all.length > kept.length ? [{ key: "others", label: __("Others") }] : [])],
    };
  }

  const compared = !!r.totals.before;
  const alike = compared ? [value] : r.values.filter((v) => v.format === format).slice(0, 3);
  const line = (row: ReportRow, label: string) => ({
    label, ...Object.fromEntries(alike.map((v) => [v.key, row.values[v.key]])), ...(compared ? { before: row.before?.[value.key] ?? null } : {}),
  });
  const points = r.rows.slice(0, r.groups[0].grain ? MAX_TIME_POINTS : MAX_POINTS).map((row) => line(row, textOf(r, row, 0)));
  if (r.rest && r.rows.length <= MAX_POINTS) points.push(line(r.rest, __("Others ({0})", [r.rest.count])));
  return {
    points: points as Plot["points"], format,
    series: [...(compared ? [{ key: "before", label: __("Before"), muted: true }] : []), ...alike.map((v) => ({ key: v.key, label: v.label }))].reverse(),
  };
}

/** How much it changed. More isn't always better, so it has no color of good or bad. */
export function Change({ now, was }: { now?: number | null; was?: number | null }) {
  const change = changeOf(now, was);
  if (change === null) return <span className="text-muted-foreground">—</span>;
  const Icon = change < 0 ? ArrowDownRightIcon : ArrowUpRightIcon;
  return <span className="inline-flex items-center gap-0.5 whitespace-nowrap tabular-nums">{change !== 0 && <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}{change > 0 && "+"}{formatValue(change, "percent")}</span>;
}

function Figures({ r, only }: { r: Result; only?: number }) {
  return (
    <div className="flex flex-wrap gap-3">
      {r.values.slice(0, only).map((v) => (
        <div key={v.key} className="min-w-36 flex-1 rounded-lg border bg-card p-3">
          <div className="text-xs text-muted-foreground">{v.label}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{formatValue(r.totals.values[v.key], v.format)}</div>
          {r.totals.before && (
            <div className="mt-0.5 flex flex-wrap gap-x-1.5 text-xs text-muted-foreground">
              {v.format !== "percent" && <Change now={r.totals.values[v.key]} was={r.totals.before[v.key]} />}
              {r.totals.before[v.key] !== null && <span>{__("before: {0}", [formatValue(r.totals.before[v.key], v.format)])}</span>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** The list with the records of a row, when a list can filter the same. */
function recordsOf(r: Result, row: ReportRow) {
  if (!r.list) return null;
  const params = new URLSearchParams(r.list.params);
  for (const [i, group] of r.groups.entries()) {
    const filter = groupFilter(group, row.keys[i]);
    if (!filter) return null;
    // A day of a week that starts before the period: the narrower of both can't be said in one filter.
    if (group.grain && [...params.keys()].some((k) => parseFilterKey(k).field === group.field)) {
      const key = [...params.keys()].find((k) => parseFilterKey(k).field === group.field)!;
      const [from, to] = params.get(key)!.split(".."), [a, b] = filter[1].split("..");
      params.delete(key);
      if (!a || !b || !from || !to) return null;
      params.set(filter[0], `${a > from ? a : from}..${b < to ? b : to}`);
      continue;
    }
    if (params.has(filter[0]) && params.get(filter[0]) !== filter[1]) return null;
    params.set(filter[0], filter[1]);
  }
  return `/desk/${r.list.entity}/list?${params}`;
}

const CELL = "px-2.5 py-1.5";
function ReportTable({ r, height }: { r: Result; height?: number }) {
  const compared = !!r.totals.before;
  const cells = (row: ReportRow, bold = false) => r.values.flatMap((v) => [
    <td key={v.key} className={cn(CELL, "text-right tabular-nums", bold && "font-semibold")}>{formatValue(row.values[v.key], v.format)}</td>,
    ...(compared ? [
      <td key={`${v.key}-b`} className={cn(CELL, "text-right tabular-nums text-muted-foreground")}>{formatValue(row.before?.[v.key], v.format)}</td>,
      ...(v.format === "percent" ? [] : [<td key={`${v.key}-c`} className={cn(CELL, "text-right")}><Change now={row.values[v.key]} was={row.before?.[v.key]} /></td>]),
    ] : []),
  ]);
  return (
    <div className="overflow-auto rounded-md border" style={height ? { maxHeight: height } : undefined}>
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
          <tr>
            {r.groups.map((g) => <th key={g.field} className={cn(CELL, "text-left font-medium")}>{g.label}</th>)}
            {r.values.flatMap((v) => [
              <th key={v.key} className={cn(CELL, "text-right font-medium")}>{v.label}</th>,
              ...(compared ? [<th key={`${v.key}-b`} className={cn(CELL, "text-right font-medium")}>{__("Before")}</th>, ...(v.format === "percent" ? [] : [<th key={`${v.key}-c`} className={cn(CELL, "text-right font-medium")}>{__("Change")}</th>])] : []),
            ])}
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row) => {
            const records = recordsOf(r, row);
            return (
              <tr key={JSON.stringify(row.keys)} className="border-t border-border hover:bg-muted/40">
                {r.groups.map((g, i) => {
                  const text = textOf(r, row, i);
                  return <td key={g.field} className={CELL}>{i === 0 && records ? <Link bare to={records} className="text-foreground hover:underline" title={__("See these records")}>{text}</Link> : text}</td>;
                })}
                {cells(row)}
              </tr>
            );
          })}
          {r.rest && (
            <tr className="border-t border-border text-muted-foreground">
              <td colSpan={r.groups.length} className={CELL}>{__("Others ({0})", [r.rest.count])}</td>{cells(r.rest)}
            </tr>
          )}
        </tbody>
        <tfoot className="sticky bottom-0 border-t-2 border-border bg-muted">
          <tr><td colSpan={r.groups.length} className={cn(CELL, "font-semibold")}>{__("Total")}</td>{cells(r.totals, true)}</tr>
        </tfoot>
      </table>
    </div>
  );
}

const dayText = (day: string) => {
  try { return new Intl.DateTimeFormat(safeLocale(regional().locale), { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${day}T00:00:00Z`)); } catch { return day; }
};
/** The days it counts, said: "this month" stops today when it is compared. */
export const periodText = (r: Result) => {
  if (!r.period?.now) return "";
  const days = ({ from, to }) => (from === to ? dayText(from) : `${dayText(from)} – ${dayText(to)}`);
  return `${r.period.field}: ${days(r.period.now)}${r.period.before ? ` · ${__("compared with {0}", [days(r.period.before)])}` : ""}`;
};

/** The report as rows of text, for a CSV. */
export function reportCells(r: Result): (string | number)[][] {
  const compared = !!r.totals.before;
  const cells = (row: ReportRow) => r.values.flatMap((v) => [row.values[v.key] ?? "", ...(compared ? [row.before?.[v.key] ?? ""] : [])]);
  const lead = (text: string) => r.groups.map((_, i) => (i ? "" : text));
  return [
    [...r.groups.map((g) => g.label), ...r.values.flatMap((v) => [v.label, ...(compared ? [`${v.label} (${__("Before").toLowerCase()})`] : [])])],
    ...r.rows.map((row) => [...r.groups.map((_, i) => textOf(r, row, i)), ...cells(row)]),
    ...(r.rest ? [[...lead(__("Others ({0})", [r.rest.count])), ...cells(r.rest)]] : []),
    ...(r.groups.length ? [[...lead(__("Total")), ...cells(r.totals)]] : [cells(r.totals)]),
  ];
}

export type Show = "all" | "chart" | "table" | "figures";

export function ReportResult({ result: r, show = "all", chart, height = 280, tableHeight }: { result: Result; show?: Show; chart?: string; height?: number; tableHeight?: number }) {
  // The chart draws itself in the browser only.
  const [client, setClient] = useState(false);
  useEffect(() => setClient(true), []);
  const plot = useMemo(() => (r.denied || r.issue ? null : plotOf(r)), [r]);
  if (r.denied) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><LockIcon className="h-4 w-4 shrink-0" /> {__("You don't have permission to see: {0}.", [r.denied.map((d) => __(d)).join(", ")])}</p>;
  if (r.issue) return <p className="whitespace-pre-wrap text-sm text-muted-foreground">{r.issue}</p>;

  const type = chart || r.chart;
  const nothing = r.groups.length > 0 && !r.rows.length;
  return (
    <div className="space-y-3">
      {(show === "figures" || !r.groups.length || (show === "all" && !!r.totals.before)) && <Figures r={r} />}
      {nothing ? <p className="py-6 text-center text-sm text-muted-foreground">{__("No records match this report.")}</p> : (
        <>
          {plot && type !== "none" && (show === "all" || show === "chart") && (
            client ? <Suspense fallback={<div style={{ height }} />}><ReportPlot plot={plot} type={type} height={height} /></Suspense> : <div style={{ height }} />
          )}
          {r.groups.length > 0 && (show === "all" || show === "table" || (show === "chart" && type === "none")) && <ReportTable r={r} height={tableHeight} />}
        </>
      )}
      {r.own && <p className="text-xs text-muted-foreground">{__("Only your own records count here: {0}.", [r.own.map((o) => __(o)).join(", ")])}</p>}
      {r.incomplete && <p className="text-xs text-muted-foreground">{__("There are too many different groups to read them all: the rows are incomplete, the total isn't. Add filters or group by something wider.")}</p>}
      {!r.incomplete && !r.rest && r.groupCount > r.rows.length && <p className="text-xs text-muted-foreground">{__("The first {0} of {1}.", [r.rows.length, r.groupCount])}</p>}
    </div>
  );
}

/** The figures of a saved report, as whoever looks at it sees them. */
export function useReport(name: string | null | undefined, options: Record<string, string> = {}, enabled = true) {
  const query = JSON.stringify(options);
  const [state, setState] = useState<{ loading: boolean; result: Result | null }>({ loading: true, result: null });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!enabled || !name) { setState({ loading: false, result: null }); return; }
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    loopar.call("Data Report", "data", { query: { name, ...JSON.parse(query) }, freeze: false, notifyError: false })
      .then((result) => { if (alive) setState({ loading: false, result }); })
      .catch((e) => { if (alive) setState({ loading: false, result: { issue: String(e?.message || __("The report could not be loaded.")).replace(/<[^>]*>/g, "") } as Result }); });
    return () => { alive = false; };
  }, [name, query, enabled, turn]);
  return { ...state, reload: () => setTurn((n) => n + 1) };
}
