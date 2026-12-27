import {
  AreaChart, Area, BarChart, Bar, CartesianGrid, Cell, Legend, LineChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { CHART_PALETTE } from "@loopar/components/desk/chart-view";
import { formatValue } from "@loopar/document/list/report-format";
import { formatNumber } from "@global/format";

/** What a chart draws: one point per group, one series per value (or per second group). */
export interface Plot {
  points: ({ label: string } & Record<string, number | string | null>)[];
  series: { key: string; label: string; muted?: boolean }[];
  format: string;
  /** The series are parts of a whole: bars pile up. */
  stacked?: boolean;
}

const color = (i: number, muted?: boolean) => (muted ? "var(--color-muted-foreground)" : CHART_PALETTE[i % (CHART_PALETTE.length - 1)]);

function PlotTooltip({ active, payload, label, format }: Record<string, any>) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="mb-1 text-muted-foreground">{label ?? payload[0].payload?.label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.payload?.fill || p.color }} />
          {payload.length > 1 && <span className="flex-1">{p.name}</span>}
          <span className="font-semibold tabular-nums">{formatValue(p.value, format)}</span>
        </div>
      ))}
    </div>
  );
}

/** The chart of a data report. Apart: it brings the charting library. */
export default function ReportPlot({ plot, type, height = 280 }: { plot: Plot; type: string; height?: number }) {
  const { points, series, format, stacked } = plot;
  const axis = { stroke: "var(--color-muted-foreground)", fontSize: 12, tickLine: false, axisLine: false };
  const parts = [
    <CartesianGrid key="grid" vertical={false} stroke="var(--color-border)" />,
    <XAxis key="x" dataKey="label" {...axis} minTickGap={12} tickFormatter={(v) => (String(v).length > 16 ? `${String(v).slice(0, 15)}…` : v)} />,
    <YAxis key="y" {...axis} width={56} tickFormatter={(v) => (format === "percent" ? formatValue(v, format) : formatNumber(v, { notation: "compact" }))} />,
    <Tooltip key="tip" content={<PlotTooltip format={format} />} cursor={{ fill: "var(--color-secondary)", opacity: 0.4 }} />,
    ...(series.length > 1 ? [<Legend key="legend" iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} />] : []),
  ];
  const margin = { top: 8, right: 8, left: 0, bottom: 0 };

  if (type === "donut") {
    const [first] = series;
    // A share of nothing, or a negative one, can't be drawn.
    const slices = points.filter((p) => Number(p[first.key]) > 0);
    return (
      <div className="flex flex-col items-center gap-3 sm:flex-row">
        <div className="w-full sm:w-1/2" style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={slices} dataKey={first.key} nameKey="label" innerRadius="55%" outerRadius="85%" paddingAngle={2} stroke="none" isAnimationActive={false}>
                {slices.map((p, i) => <Cell key={p.label} fill={color(i)} />)}
              </Pie>
              <Tooltip content={<PlotTooltip format={format} />} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="max-h-64 w-full space-y-1.5 overflow-y-auto text-sm sm:w-1/2">
          {slices.map((p, i) => (
            <li key={p.label} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color(i) }} />
              <span className="min-w-0 flex-1 truncate">{p.label}</span>
              <span className="tabular-nums text-muted-foreground">{formatValue(p[first.key], format)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {type === "line" ? (
          <LineChart data={points} margin={margin}>
            {parts}
            {series.map((s, i) => <Line key={s.key} dataKey={s.key} name={s.label} stroke={color(i, s.muted)} strokeWidth={2} strokeDasharray={s.muted ? "4 4" : undefined} dot={points.length < 2} activeDot={{ r: 4 }} isAnimationActive={false} />)}
          </LineChart>
        ) : type === "area" ? (
          <AreaChart data={points} margin={margin}>
            {parts}
            {series.map((s, i) => <Area key={s.key} dataKey={s.key} name={s.label} stackId={stacked ? "all" : undefined} stroke={color(i, s.muted)} fill={color(i, s.muted)} fillOpacity={0.15} strokeWidth={2} isAnimationActive={false} />)}
          </AreaChart>
        ) : (
          <BarChart data={points} margin={margin}>
            {parts}
            {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} stackId={stacked ? "all" : undefined} fill={color(i, s.muted)} fillOpacity={s.muted ? 0.5 : 1} radius={stacked ? 0 : [4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false} />)}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
