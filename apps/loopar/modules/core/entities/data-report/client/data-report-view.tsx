import { useEffect, useMemo, useRef, useState } from "react";
import { DownloadIcon, PrinterIcon, SparklesIcon } from "lucide-react";
import DeskUI from "@loopar/document/chrome/desk-ui";
import { useActions, useDocument } from "@loopar/document";
import { Input } from "@cn/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@cn/components/ui/select";
import { award, canOn } from "@context/permissions";
import loopar from "loopar";
import { Button } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { toCsv, csvFileName } from "@global/csv";
import { DATA_REPORT_CHARTS, REPORT_RANGES } from "@global/report-spec";
import { downloadText } from "@@table/list-url";
import { ReportResult, periodText, reportCells, useReport } from "@loopar/components/data-report/report-result";
import { askAbout } from "@loopar/components/assistant/assistant-store";

export const config = { hasHistory: false, hasSidebar: false, hasPrint: false, titleField: "title" };

// Labels are functions: translated on render, in the page's language.
const RANGE: Record<string, () => string> = {
  today: () => __("Today"), yesterday: () => __("Yesterday"), this_week: () => __("This week"), last_week: () => __("Last week"),
  this_month: () => __("This month"), last_month: () => __("Last month"), this_quarter: () => __("This quarter"), last_quarter: () => __("Last quarter"),
  this_year: () => __("This year"), last_year: () => __("Last year"), last_7_days: () => __("Last 7 days"), last_30_days: () => __("Last 30 days"),
  last_90_days: () => __("Last 90 days"), last_12_months: () => __("Last 12 months"), all: () => __("All the time"), custom: () => __("Other dates"),
};
const COMPARE: Record<string, () => string> = { none: () => __("Without comparing"), previous: () => __("With the period before"), last_year: () => __("With the year before") };
const CHART: Record<string, () => string> = { bar: () => __("Bars"), line: () => __("Line"), area: () => __("Area"), donut: () => __("Donut"), none: () => __("No chart") };

function Choice({ value, options, label, onChange }: { value: string; options: [string, string][]; label: string; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-auto min-w-36" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([v, text]) => <SelectItem key={v} value={v}>{text}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/** A saved report: another period or chart is only for looking, the report stays as it is. */
export default function DataReportView() {
  const { ctrl, Document }: Record<string, any> = useDocument();
  const { name, title, description } = Document.data || {};
  const definition = useMemo(() => { try { return JSON.parse(Document.data?.definition || "{}"); } catch { return {}; } }, [Document.data?.definition]);
  const period = definition.period;
  const [range, setRange] = useState<string>(period?.range || "");
  const [days, setDays] = useState({ from: period?.from || "", to: period?.to || "" });
  const [compare, setCompare] = useState<string>(period?.compare || "none");
  const [chart, setChart] = useState<string>(definition.chart || "bar");

  const options = period ? { range, compare: compare === "none" ? "" : compare, ...(range === "custom" ? days : {}) } : {};
  const ready = range !== "custom" || (!!days.from && !!days.to && days.from <= days.to);
  const { loading, result } = useReport(name, options, ready);

  // Another period or chart is only on this screen until it is kept.
  const was = { range: period?.range || "", from: period?.from || "", to: period?.to || "", compare: period?.compare || "none", chart: definition.chart || "bar" };
  const other = chart !== was.chart || range !== was.range || (range !== "all" && compare !== was.compare) || (range === "custom" && (days.from !== was.from || days.to !== was.to));
  const back = () => { setRange(was.range); setDays({ from: was.from, to: was.to }); setCompare(was.compare); setChart(was.chart); };
  const keep = () => loopar.call("Data Report", "keep", { body: { name, chart, range, ...days, compare: compare === "none" ? "" : compare } })
    .then(() => loopar.refresh({ freeze: false }));

  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    // Let the sheet (and the chart at its new width) paint first.
    const timer = setTimeout(() => window.print(), 500);
    return () => { clearTimeout(timer); window.removeEventListener("afterprint", done); };
  }, [printing]);

  const usable = !!result && !result.denied && !result.issue;
  // The header keeps the actions it drew: they read what is on the screen now.
  const now = useRef<typeof result>(null);
  now.current = usable ? result : null;
  useActions({
    ask: { label: __("Change it with the assistant"), icon: SparklesIcon, visible: award("AI Conversation", "ask"), onClick: () => askAbout(name) },
    csv: { label: "CSV", icon: DownloadIcon, title: __("Download this report as CSV"), onClick: () => { const r = now.current; if (r) downloadText(csvFileName(title, r.period?.now?.to || new Date().toISOString().slice(0, 10)), toCsv(reportCells(r))); } },
    print: { label: __("Print"), icon: PrinterIcon, onClick: () => { if (now.current) setPrinting(true); } },
  });

  return (
    <DeskUI docRef={ctrl}>
      <div className="flex flex-wrap items-center gap-2" data-print-hide>
        {period && (
          <>
            <Choice label={__("Period")} value={range} onChange={setRange} options={REPORT_RANGES.map((r) => [r, RANGE[r]()])} />
            {range === "custom" && (["from", "to"] as const).map((k) => (
              <Input key={k} type="date" className="h-9 w-40" aria-label={k === "from" ? __("From") : __("To")} value={days[k]} onChange={(e) => setDays((d) => ({ ...d, [k]: e.target.value }))} />
            ))}
            {range !== "all" && <Choice label={__("Compare")} value={compare} onChange={setCompare} options={Object.entries(COMPARE).map(([k, t]) => [k, t()])} />}
          </>
        )}
        {!!definition.groups?.length && <Choice label={__("Chart")} value={chart} onChange={setChart} options={DATA_REPORT_CHARTS.map((c) => [c, CHART[c]()])} />}
        {other && ready && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {__("Only on your screen")}
            {canOn("Data Report", "update", Document.data) && <Button type="button" size="sm" variant="outline" onClick={keep}>{__("Save it like this")}</Button>}
            <Button type="button" size="sm" variant="ghost" onClick={back}>{__("As it was")}</Button>
          </span>
        )}
      </div>
      <div
        className={cn("space-y-3 pt-3 transition-opacity", loading && "opacity-60", printing && "lp-print-sheet")}
        data-print-sheet={printing ? "" : undefined}
        style={printing ? { width: "7in", boxSizing: "content-box" } : undefined}
      >
        {printing && <h1 className="text-lg font-semibold">{title}</h1>}
        {(description || usable) && (
          <div className="text-sm text-muted-foreground">
            {description && <p>{description}</p>}
            {usable && <p className="text-xs">{periodText(result!)}</p>}
          </div>
        )}
        {result && <ReportResult result={result} chart={chart} height={320} />}
      </div>
    </DeskUI>
  );
}
