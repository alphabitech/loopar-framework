import { ChartView } from "@loopar/components/desk/chart-view";

/** Chart of a report (loads on demand). */
export default function ReportChart(props: { type: string; labels: string[]; values: number[] }) {
  return <ChartView data={{ type: props.type, labels: props.labels, values: props.values }} height={260} />;
}
