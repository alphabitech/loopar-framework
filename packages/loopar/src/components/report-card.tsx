import { cn } from "@cn/lib/utils";
import { Link } from "@link";
import { useDesigner } from "@context/designer-context";
import { ChartView, SAMPLE_CHART } from "@loopar/components/desk/chart-view";
import { ReportResult, periodText, useReport } from "./data-report/report-result";
import type { Show } from "./data-report/report-result";

/** Dashboard element: a Data Report. The report holds what it asks for; this only says how it looks. */
export default function ReportCard(props?) {
  const data: Record<string, any> = props.data || {};
  const { designerMode } = useDesigner();
  const { loading, result } = useReport(data.report, {}, !designerMode);
  if (!designerMode && result?.denied) return null;

  const height = Math.min(Math.max(parseInt(data.height, 10) || 260, 120), 640);
  const title = data.label || (result as any)?.title || data.report || "Report";
  return (
    <div className={cn("w-full rounded-xl border bg-card p-4", props.className)}>
      <div className="mb-3">
        {designerMode || !data.report ? <div className="font-semibold">{title}</div>
          : <Link bare to={`/desk/Data Report/view?name=${encodeURIComponent(data.report)}`} className="font-semibold text-foreground hover:underline">{title}</Link>}
        {result && !result.issue && <div className="text-xs text-muted-foreground">{periodText(result)}</div>}
      </div>
      {designerMode ? <ChartView data={SAMPLE_CHART} height={height} />
        : result ? <div className={cn("transition-opacity", loading && "opacity-60")}><ReportResult result={result} show={(data.show as Show) || "chart"} height={height} tableHeight={height} /></div>
          : <div className="text-sm text-muted-foreground" style={{ height }}>{loading ? "…" : "Choose a report"}</div>}
    </div>
  );
}

ReportCard.dontHaveMetaElements = ["name", "text"];

ReportCard.metaFields = () => [
  {
    group: "content",
    elements: {
      report: { element: CONNECTION, data: { label: "Report", options: "Data Report", description: "A Data Report record." } },
      show: { element: SELECT, data: { label: "Show", options: "chart:Chart\ntable:Table\nfigures:Figures\nall:All" } },
      height: { element: INPUT, data: { label: "Height (px)", format: "int", default_value: 260 } },
    },
  },
];
