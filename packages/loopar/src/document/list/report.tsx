import { createEffect, createMemo, createSignal, For, lazy, Loading, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import loopar, { useRealtime } from "loopar";
import { ArrowDownIcon, ArrowUpIcon, DownloadIcon, Loader2, PrinterIcon, SigmaIcon } from "@@tools/icons";
import { Link } from "@link";
import { Button } from "@cn/components/ui/button";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@cn/components/ui/select";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableFooter, TableHeader, TableRow } from "@cn/components/ui/table";
import { cn } from "@cn/lib/utils";
import { useWorkspace } from "@workspace/workspace-context";
import { useViewOptions } from "@loopar/document";
import { useTable } from "@@table/table-context";
import { TableSearch } from "@@table/TableSearch";
import { ListFilters } from "@@table/ListFilters";
import { listFields, storedFields, groupableFields, summableFields, isDateKind } from "@@table/list-fields";
import { queryOf, urlWith, downloadText } from "@@table/list-url";
import {
  parseReportSpec, formatReportSpec, reportValueKey,
  REPORT_PARAMS, REPORT_CHART_PARAM, REPORT_FUNCTIONS, REPORT_CHARTS, MAX_REPORT_VALUES, DEFAULT_GRAIN,
} from "@global/list-report";
import { BUCKET_GRAINS, bucketDays } from "@global/date-buckets";
import { parseFilterKey, filterKey, RANGE_SEPARATOR } from "@global/list-filters";
import { toCsv, csvFileName } from "@global/csv";
import { formatNumber, formatCurrency, regional, safeLocale } from "@global/format";
import { __ } from "@global/i18n";
// The chart (SVG) loads with the first report that draws one.
const ReportChart = lazy(() => import("./report-chart"));

/**
 * Report view of a list: its records grouped by one or two fields, counted,
 * with numeric fields aggregated, a chart and the totals. The report is in
 * the URL next to the list's filters (global/list-report.ts), so it can be
 * shared; its data comes from `{Entity}/report`. A group's count leads to
 * the records behind it. Print puts the chart and the table on a print sheet
 * (document/print/print.css): paper, or the browser's "Save as PDF".
 */

const NONE = "__none__";
const CHART_POINTS = 40;

// Labels are functions: translated on render, in the page's language.
const GRAIN_LABEL = {
  day: () => __("Day"), week: () => __("Week"), month: () => __("Month"), quarter: () => __("Quarter"), year: () => __("Year"),
};
const FN_LABEL = {
  sum: (field?) => __("Sum of {0}", [field]),
  avg: (field?) => __("Average of {0}", [field]),
  min: (field?) => __("Min of {0}", [field]),
  max: (field?) => __("Max of {0}", [field]),
};
const FN_SHORT = { sum: () => __("Sum"), avg: () => __("Average"), min: () => __("Min"), max: () => __("Max") };
const CHART_LABEL = {
  bar: () => __("Bars"), line: () => __("Line"), area: () => __("Area"), donut: () => __("Donut"), none: () => __("No chart"),
};

const Spinner = () => (
  <div class="flex justify-center py-16"><Loader2 class="size-6 animate-spin text-muted-foreground" /></div>
);

/** A time bucket (global/date-buckets.ts) as people read it. */
function bucketLabel(key?, grain?) {
  const locale = safeLocale(regional().locale);
  const text = (day?, options?) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options }).format(new Date(`${day}T00:00:00Z`));
  try {
    if (grain === "year") return key;
    if (grain === "quarter") { const [year, quarter] = key.split("-Q"); return `Q${quarter} ${year}`; }
    if (grain === "month") return text(`${key}-01`, { month: "short", year: "numeric" });
    if (grain === "week") return __("Week of {0}", [text(key, { month: "short", day: "numeric", year: "numeric" })]);
    return text(key, { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return key;
  }
}

/** What a group key reads as: its label, its time bucket, or the key itself; null when empty. */
function groupText(group?, key?, label?) {
  if (key === "" || key === null || key === undefined) return null;
  if (label !== null && label !== undefined && label !== "") return String(label);
  return group.grain ? bucketLabel(key, group.grain) : String(key);
}

const formatValue = (value?, format?) => {
  if (value === null || value === undefined) return "—";
  return format === "currency" ? formatCurrency(value) : formatNumber(value, { maximumFractionDigits: 2 });
};

/** The list filter that selects the records of one group. */
function groupFilter(group?, key?) {
  if (key === "") return [filterKey(group.field, "empty"), "1"];
  if (group.grain) {
    const days = bucketDays(key, group.grain);
    return days ? [filterKey(group.field, "between"), days.join(RANGE_SEPARATOR)] : null;
  }
  return [filterKey(group.field, "eq"), key];
}

function FieldSelect(props: { value?: string | null; fields: any[]; onChange: (name: string | null) => void; noneLabel: string; label: string }) {
  return (
    <Select value={props.value || NONE} onValueChange={(next) => props.onChange(next === NONE ? null : next)}>
      <SelectTrigger class="h-9 w-44" aria-label={props.label}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{props.noneLabel}</SelectItem>
        <For each={props.fields}>{(f) => <SelectItem value={f.name}>{__(f.label)}</SelectItem>}</For>
      </SelectContent>
    </Select>
  );
}

function GrainSelect(props: { value?: string; onChange: (grain: string) => void }) {
  return (
    <Select value={props.value || DEFAULT_GRAIN} onValueChange={props.onChange}>
      <SelectTrigger class="h-9 w-28" aria-label={__("Group dates by")}><SelectValue /></SelectTrigger>
      <SelectContent>
        <For each={BUCKET_GRAINS}>{(grain) => <SelectItem value={grain}>{GRAIN_LABEL[grain]()}</SelectItem>}</For>
      </SelectContent>
    </Select>
  );
}

type Order = { key: string; dir: "asc" | "desc" } | null;
type ReportState = { loading: boolean; data: any; issue: string | null };

export function ReportView(props: { ctrl: any }) {
  const Document = () => props.ctrl.Document;
  const entity = () => Document().Entity?.name;
  const workspace = useWorkspace();
  const currentUrl = () => workspace.pathname;
  const table = useTable();
  const options = useViewOptions();

  const fields = createMemo(() => listFields(table.baseColumns(), { recordDates: !!Document().record_dates }));
  const byName = createMemo(() => Object.fromEntries(fields().map((f) => [f.name, f])));
  const groupable = createMemo(() => groupableFields(fields()));
  const summable = createMemo(() => summableFields(storedFields(fields())));

  const spec = createMemo(() => parseReportSpec(Object.fromEntries(queryOf(currentUrl()))) || { groups: [], values: [], chart: "bar" });

  // What the data depends on: the filters and the report, not the page, the sort or the chart type.
  const dataQuery = createMemo(() => {
    const params = queryOf(currentUrl());
    ["page", "sort", "preloaded", "workspace", REPORT_CHART_PARAM].forEach((key) => params.delete(key));
    return params.toString();
  });

  const [state, setState] = createSignal<ReportState>({ loading: true, data: null, issue: null }, { ownedWrite: true });
  const [tick, setTick] = createSignal(0, { ownedWrite: true });
  const [order, setOrder] = createSignal<Order>(null, { ownedWrite: true });

  useRealtime(() => (entity() ? `${entity()}.changed` : null), () => setTick((n) => n + 1));

  createEffect(
    () => [entity(), dataQuery(), tick()] as const,
    ([name, query]) => {
      let alive = true;
      setState((s) => ({ ...s, loading: true }));
      loopar.call(name, "report", { query: Object.fromEntries(new URLSearchParams(query)), freeze: false, notifyError: false })
        .then((data) => alive && setState({ loading: false, data: data || null, issue: null }))
        .catch((e) => alive && setState({ loading: false, data: null, issue: e?.message || __("The report could not be loaded.") }));
      return () => { alive = false; };
    },
  );

  createEffect(dataQuery, () => { setOrder(null); });

  // Printing: the report becomes a print sheet (light, no controls) while the
  // browser's print dialog is open.
  const [printing, setPrinting] = createSignal(false, { ownedWrite: true });
  createEffect(printing, (on) => {
    if (!on) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    // Let the sheet (and the chart at its new width) paint first.
    const timer = setTimeout(() => window.print(), 500);
    return () => { clearTimeout(timer); window.removeEventListener("afterprint", done); };
  });

  /** The filters the report was run with, as the URL writes them: the print sheet says what it shows. */
  const filterText = createMemo(() => {
    const params = queryOf(currentUrl());
    ["page", "sort", "preloaded", "workspace", ...REPORT_PARAMS].forEach((key) => params.delete(key));
    return [...params].map(([key, value]) => {
      const { field, op } = parseFilterKey(key);
      return `${__(byName()[field]?.label || field)}${op ? ` (${op})` : ""}: ${value}`;
    }).join(" · ");
  });

  const setSpec = (next: any) => {
    workspace.navigate(urlWith(currentUrl(), (params) => {
      REPORT_PARAMS.forEach((key) => params.delete(key));
      Object.entries(formatReportSpec(next)).forEach(([key, value]) => params.set(key, value as string));
      params.delete("page");
    }), { replace: true });
  };

  const setGroup = (index: number, name: string | null) => {
    const s = spec();
    const groups = s.groups.slice(0, index);
    if (name) groups.push({ field: name, grain: isDateKind(byName()[name]?.kind) ? (s.groups[index]?.grain || DEFAULT_GRAIN) : null });
    // A second level stays while it still differs from the first.
    if (index === 0 && name && s.groups[1] && s.groups[1].field !== name) groups.push(s.groups[1]);
    setSpec({ ...s, groups });
  };

  const setGrain = (index: number, grain: string) => {
    const s = spec();
    setSpec({ ...s, groups: s.groups.map((g, i) => (i === index ? { ...g, grain } : g)) });
  };

  const toggleValue = (value: { fn: string; field: string }, checked: boolean) => {
    const s = spec();
    const key = reportValueKey(value);
    const values = checked
      ? [...s.values, value].slice(0, MAX_REPORT_VALUES)
      : s.values.filter((v) => reportValueKey(v) !== key);
    setSpec({ ...s, values });
  };

  const data = () => state().data;
  const groups = () => data()?.groups || [];
  const values = () => data()?.values || [];

  const rows = createMemo(() => {
    const list = [...(data()?.rows || [])];
    const o = order();
    if (!o) return list;
    const read = (row) => (o.key === "count" ? row.count
      : o.key.startsWith("group:") ? row.keys[Number(o.key.slice(6))]
      : row.values?.[o.key]);
    const direction = o.dir === "desc" ? -1 : 1;
    return list.sort((a, b) => {
      const x = read(a), y = read(b);
      if (x === y) return 0;
      // Empty values close the list either way.
      if (x === null || x === undefined || x === "") return 1;
      if (y === null || y === undefined || y === "") return -1;
      const result = typeof x === "number" && typeof y === "number" ? x - y
        : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" });
      return result * direction;
    });
  });

  const toggleOrder = (key: string) => setOrder((current) => (
    current?.key !== key ? { key, dir: key.startsWith("group:") ? "asc" : "desc" }
      : current.dir === "desc" && !key.startsWith("group:") ? { key, dir: "asc" }
      : current.dir === "asc" && key.startsWith("group:") ? { key, dir: "desc" }
      : null
  ));

  const rowLabels = (row) => groups().map((group, i) => groupText(group, row.keys[i], row.labels?.[i]) ?? __("(empty)"));

  /** List of the records behind a group: the report's filters plus the group's. */
  const recordsUrl = (row) => urlWith(currentUrl(), (params) => {
    [...REPORT_PARAMS, "page"].forEach((key) => params.delete(key));
    groups().forEach((group, i) => {
      const filter = groupFilter(group, row.keys[i]);
      if (!filter) return;
      for (const key of [...params.keys()]) {
        if (parseFilterKey(key).field === group.field) params.delete(key);
      }
      params.set(filter[0], filter[1]);
    });
  });

  // The chart draws the first value (or the count) of each group.
  const metric = () => values()[0] || null;
  const metricLabel = () => (metric() ? FN_LABEL[metric().fn](metric().label) : __("Records"));
  const chart = createMemo(() => {
    const s = spec();
    if (s.chart === "none" || !groups().length || !rows().length) return null;
    const m = metric();
    const shown = rows().slice(0, CHART_POINTS);
    return {
      type: s.chart,
      labels: shown.map((row) => rowLabels(row).join(" · ")),
      values: shown.map((row) => Number(m ? row.values?.[m.key] : row.count) || 0),
    };
  });

  const download = () => {
    const d = data();
    const header = [...groups().map((g) => g.label), __("Records"), ...values().map((v) => FN_LABEL[v.fn](v.label))];
    const body = rows().map((row) => [...rowLabels(row), row.count, ...values().map((v) => row.values?.[v.key] ?? "")]);
    const total = groups().length
      ? [[__("Total"), ...groups().slice(1).map(() => ""), d.totals.count, ...values().map((v) => d.totals.values?.[v.key] ?? "")]]
      : [];
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    downloadText(csvFileName(`${entity()} report`, day), toCsv([header, ...body, ...total]));
  };

  const HeadButton = (p: { sortKey: string; class?: string; children?: JSX.Element }) => {
    const active = () => order()?.key === p.sortKey;
    return (
      <button type="button" onClick={() => toggleOrder(p.sortKey)} class={cn("group/sort inline-flex items-center gap-1 hover:text-foreground", active() && "text-foreground", p.class)}>
        <span class="truncate">{p.children}</span>
        <Dynamic
          component={active() && order().dir === "asc" ? ArrowUpIcon : ArrowDownIcon}
          class={cn("h-3.5 w-3.5 shrink-0", !active() && "opacity-0 group-hover/sort:opacity-60")}
        />
      </button>
    );
  };

  const first = () => spec().groups[0];
  const second = () => spec().groups[1];
  const grainText = (g) => (g.grain ? ` (${GRAIN_LABEL[g.grain]().toLowerCase()})` : "");

  return (
    <div class="flex flex-col gap-3">
      <Show when={options.hasSearchForm !== false}>
        <div class="flex items-start gap-2" data-print-hide>
          <div class="min-w-0 flex-1"><TableSearch onChange={table.search} /></div>
          <ListFilters />
        </div>
      </Show>

      <div class="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-2" data-print-hide>
        <span class="pl-1 text-sm text-muted-foreground">{__("Group by")}</span>
        <FieldSelect value={first()?.field} fields={groupable()} onChange={(name) => setGroup(0, name)} noneLabel={__("Nothing (totals only)")} label={__("Group by")} />
        <Show when={first()?.grain}><GrainSelect value={first().grain} onChange={(grain) => setGrain(0, grain)} /></Show>

        <Show when={first()}>
          <span class="pl-1 text-sm text-muted-foreground">{__("then by")}</span>
          <FieldSelect value={second()?.field} fields={groupable().filter((f) => f.name !== first().field)} onChange={(name) => setGroup(1, name)} noneLabel={__("Nothing")} label={__("Then by")} />
          <Show when={second()?.grain}><GrainSelect value={second().grain} onChange={(grain) => setGrain(1, grain)} /></Show>
        </Show>

        <Show when={summable().length > 0}>
          <DropdownMenu placement="bottom-start">
            <DropdownMenuTrigger as={Button} type="button" variant="outline" class="h-9 gap-1 px-3">
              <SigmaIcon class="h-4 w-4" />
              {__("Values")}
              <Show when={spec().values.length > 0}><span class="rounded-full bg-muted px-1.5 text-xs tabular-nums">{spec().values.length}</span></Show>
            </DropdownMenuTrigger>
            <DropdownMenuContent class="max-h-96 w-56 overflow-y-auto">
              <For each={summable()}>{(field, index) => (
                <>
                  <Show when={index() > 0}><DropdownMenuSeparator /></Show>
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>{__(field.label)}</DropdownMenuLabel>
                    <For each={REPORT_FUNCTIONS}>{(fn) => {
                      const checked = () => spec().values.some((v) => v.fn === fn && v.field === field.name);
                      return (
                        <DropdownMenuCheckboxItem
                          checked={checked()}
                          disabled={!checked() && spec().values.length >= MAX_REPORT_VALUES}
                          onChange={(next) => toggleValue({ fn, field: field.name }, !!next)}
                          // Keep the menu open: several values are usually picked at once.
                          closeOnSelect={false}
                        >
                          {FN_SHORT[fn]()}
                        </DropdownMenuCheckboxItem>
                      );
                    }}</For>
                  </DropdownMenuGroup>
                </>
              )}</For>
            </DropdownMenuContent>
          </DropdownMenu>
        </Show>

        <div class="flex-1" />

        <Show when={first()}>
          <Select value={spec().chart} onValueChange={(chartType) => setSpec({ ...spec(), chart: chartType })}>
            <SelectTrigger class="h-9 w-32" aria-label={__("Chart")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <For each={REPORT_CHARTS}>{(type) => <SelectItem value={type}>{CHART_LABEL[type]()}</SelectItem>}</For>
            </SelectContent>
          </Select>
        </Show>
        <Button type="button" variant="outline" class="h-9 gap-1 px-3" disabled={!data() || state().loading} onClick={download} title={__("Download this report as CSV")}>
          <DownloadIcon class="h-4 w-4" />
          CSV
        </Button>
        <Button type="button" variant="outline" class="h-9 gap-1 px-3" disabled={!data() || state().loading} onClick={() => setPrinting(true)} title={__("Print this report, or save it as PDF")}>
          <PrinterIcon class="h-4 w-4" />
          {__("Print")}
        </Button>
      </div>

      <Show
        when={!state().issue}
        fallback={<div class="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{state().issue}</div>}
      >
        <Show when={data()} fallback={<Spinner />}>
          <div
            class={cn("flex flex-col gap-3 transition-opacity", state().loading && "opacity-60", printing() && "lp-print-sheet")}
            data-print-sheet={printing() ? "" : undefined}
            // A fixed width that fits Letter and A4 inside the printer's margins:
            // the chart is drawn at the size it prints, and the table fills the sheet.
            style={printing() ? { width: "7in", "box-sizing": "content-box" } : undefined}
          >
            <Show when={printing()}>
              <div>
                <div class="text-lg font-semibold">{__(entity())} — {__("Report")}</div>
                <div class="text-xs text-muted-foreground">
                  {[
                    groups().length ? `${__("Group by")}: ${groups().map((g) => g.label + grainText(g)).join(", ")}` : null,
                    filterText() || null,
                    new Intl.DateTimeFormat(safeLocale(regional().locale), { dateStyle: "medium", timeStyle: "short" }).format(new Date()),
                  ].filter(Boolean).join(" · ")}
                </div>
              </div>
            </Show>
            <Show when={chart()}>
              {(c) => (
                <div class="rounded-md border p-3">
                  <div class="mb-2 text-sm text-muted-foreground">
                    {metricLabel()}
                    {rows().length > CHART_POINTS ? ` · ${__("first {0} groups", [CHART_POINTS])}` : ""}
                  </div>
                  <Loading fallback={null}><ReportChart type={c().type} labels={c().labels} values={c().values} /></Loading>
                </div>
              )}
            </Show>

            <div class="border">
              <Table class="w-full">
                <TableHeader class="bg-muted/40">
                  <TableRow class="[&>td]:h-10 [&>td]:py-2 [&>td]:text-sm [&>td]:font-medium [&>td]:text-muted-foreground">
                    <For each={groups()}>{(group, i) => (
                      <TableCell>
                        <HeadButton sortKey={`group:${i()}`}>{group.label}{grainText(group)}</HeadButton>
                      </TableCell>
                    )}</For>
                    <TableCell class="text-right"><HeadButton sortKey="count" class="flex-row-reverse">{__("Records")}</HeadButton></TableCell>
                    <For each={values()}>{(v) => (
                      <TableCell class="text-right">
                        <HeadButton sortKey={v.key} class="flex-row-reverse">{FN_LABEL[v.fn](v.label)}</HeadButton>
                      </TableCell>
                    )}</For>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <Show
                    when={rows().length}
                    fallback={
                      <TableRow>
                        <TableCell colspan={groups().length + 1 + values().length} class="py-10 text-center text-sm text-muted-foreground">
                          {__("No records match these filters.")}
                        </TableCell>
                      </TableRow>
                    }
                  >
                    <For each={rows()}>{(row) => (
                      <TableRow class="hover:bg-muted/40">
                        <For each={groups()}>{(group, i) => {
                          const text = () => groupText(group, row.keys[i()], row.labels?.[i()]);
                          return (
                            <TableCell class={cn("py-2 align-middle", i() === 0 && "font-medium", text() === null && "italic text-muted-foreground")}>
                              {text() ?? __("(empty)")}
                            </TableCell>
                          );
                        }}</For>
                        <TableCell class="py-2 text-right align-middle tabular-nums">
                          <Show when={groups().length} fallback={formatNumber(row.count)}>
                            <Link to={recordsUrl(row)} class="p-0 hover:underline" title={__("See these records")}>{formatNumber(row.count)}</Link>
                          </Show>
                        </TableCell>
                        <For each={values()}>{(v) => (
                          <TableCell class="py-2 text-right align-middle tabular-nums">{formatValue(row.values?.[v.key], v.format)}</TableCell>
                        )}</For>
                      </TableRow>
                    )}</For>
                  </Show>
                </TableBody>
                <Show when={groups().length > 0 && rows().length > 0}>
                  <TableFooter>
                    <TableRow>
                      <TableCell colspan={groups().length} class="py-2 font-semibold">{__("Total")}</TableCell>
                      <TableCell class="py-2 text-right font-semibold tabular-nums">{formatNumber(data().totals.count)}</TableCell>
                      <For each={values()}>{(v) => (
                        <TableCell class="py-2 text-right font-semibold tabular-nums">{formatValue(data().totals.values?.[v.key], v.format)}</TableCell>
                      )}</For>
                    </TableRow>
                  </TableFooter>
                </Show>
              </Table>
            </div>

            <Show when={data().truncated}>
              <p class="text-xs text-muted-foreground">
                {__("This report has more groups than it can show ({0}). Add filters or group by a wider period to see all of it.", [formatNumber(data().groupCount)])}
              </p>
            </Show>
          </div>
        </Show>
      </Show>
    </div>
  );
}
