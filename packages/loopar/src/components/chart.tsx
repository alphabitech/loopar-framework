import { Show } from "solid-js";
import { cn } from "@cn/lib/utils";
import { useDesigner } from "@context/designer-context";
import { ChartView, useChartData, SAMPLE_CHART } from "@loopar/components/desk/chart-view";

/**
 * Desk page element: a Dashboard Chart (bar / line / area / donut). The chart
 * record holds the query; the element only picks it and how it looks.
 */
export default function Chart(props?) {
  const designer = useDesigner();
  const data = (): Record<string, any> => props.data || {};
  const chart = useChartData(() => data().chart, { designing: () => !!designer.designerMode });
  const height = () => Math.min(Math.max(parseInt(data().height, 10) || 260, 120), 640);

  return (
    <Show when={!chart.data?.denied}>
      <div class={cn("w-full rounded-xl border bg-card p-4", props.class)}>
        <div class="mb-3">
          <div class="font-semibold">{data().label || chart.data?.label || data().chart || "Chart"}</div>
          <Show when={data().description}><div class="text-sm text-muted-foreground">{data().description}</div></Show>
        </div>
        <ChartView
          data={designer.designerMode ? SAMPLE_CHART : chart.data}
          type={data().chart_type || undefined}
          height={height()}
          format={data().format}
          loading={!designer.designerMode && chart.loading}
        />
      </div>
    </Show>
  );
}

Chart.dontHaveMetaElements = ["name", "text"];

Chart.metaFields = () => [
  {
    group: "content",
    elements: {
      chart: { element: CONNECTION, data: { label: "Chart", options: "Dashboard Chart", description: "A Dashboard Chart record." } },
      chart_type: { element: SELECT, data: { label: "Show as", options: "\nbar\nline\narea\ndonut", description: "Empty = the chart's own type." } },
      height: { element: INPUT, data: { label: "Height (px)", format: "int", default_value: 260 } },
      format: { element: SELECT, data: { label: "Format", options: "number\ncurrency" } },
      description: { element: INPUT, data: { label: "Description" } },
    },
  },
];
