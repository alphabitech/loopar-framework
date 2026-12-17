import { createEffect, createSignal, For, Show, untrack } from "solid-js";
import { useDocument } from '@loopar/document';
import { PageLayout } from '@loopar/page';
import { loopar } from "loopar";
import { CartesianChart, DonutChart } from "@loopar/components/charts/svg-chart";
import { __ } from "loopar";

const C = {
  primary: "var(--color-primary)",
  ring: "var(--color-ring)",
  muted: "var(--color-muted-foreground)",
};

const PALETTE = [
  "var(--color-primary)", 
  "var(--color-success, #1D9E75)", 
  "var(--color-warning, #BA7517)", 
  "var(--color-destructive)", 
  "#3B82F6",
  "#EC4899",
  "#14B8A6",
  "var(--color-ring)",
];

const DAYS_OPTIONS = [
  { label: "7d",  value: 7  },
  { label: "30d", value: 30 },
  { label: "90d", value: 90 },
];

function diffLabel(diff?) {
  if (!diff || diff === 0) return null;
  return { text: `${diff > 0 ? "+" : ""}${diff}% vs previous period`, positive: diff > 0 };
}

function fmtDuration(seconds?) {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m}m ${rem}s` : `${m}m`;
}

function KpiCard(props: { label: string; value?: any; diff?: number | null; display?: string }) {
  const d = () => diffLabel(props.diff);
  return (
    <div class="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-5">
      <span class="text-xs uppercase tracking-widest text-muted-foreground">{props.label}</span>
      <span class="text-3xl font-bold text-card-foreground">
        {props.display != null ? props.display : Number(props.value || 0).toLocaleString()}
      </span>
      <Show when={d()}>
        <span class={`text-xs font-medium ${d().positive ? "text-success" : "text-destructive"}`}>{d().text}</span>
      </Show>
    </div>
  );
}

function SectionTitle(props: { children?: any }) {
  return <h3 class="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">{props.children}</h3>;
}

function Panel(props: { children?: any; class?: string }) {
  return <div class={`rounded-xl border border-border bg-card p-5 ${props.class || ""}`}>{props.children}</div>;
}

function HBar(props: { label: string; value: number; max: number; color?: string }) {
  const pct = () => (props.max > 0 ? (props.value / props.max) * 100 : 0);
  return (
    <div class="mb-2.5">
      <div class="mb-1 flex justify-between text-xs">
        <span class="max-w-[70%] truncate text-card-foreground">{props.label}</span>
        <span class="font-semibold text-card-foreground">{Number(props.value).toLocaleString()}</span>
      </div>
      <div class="h-1.5 overflow-hidden rounded-full bg-muted">
        <div class="h-full rounded-full transition-all duration-500" style={{ width: `${pct()}%`, "background-color": props.color || "var(--color-primary)" }} />
      </div>
    </div>
  );
}

function PeriodBtn(props: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={() => props.onClick()}
      class={`cursor-pointer rounded-full border px-3.5 py-1 text-xs font-semibold transition-all
        ${props.active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-transparent text-muted-foreground hover:border-primary hover:text-primary"
        }`}
    >
      {props.label}
    </button>
  );
}

function Empty() {
  return <p class="py-2 text-sm text-muted-foreground">{__("No data yet")}</p>;
}

/** A ranked list of horizontal bars, or "No data yet". */
function Ranking(props: { rows: any[]; labelKey: string }) {
  const max = () => Math.max(...props.rows.map((r) => r.views), 1);
  return (
    <Show when={props.rows.length} fallback={<Empty />}>
      <For each={props.rows}>{(r: any, i) => <HBar label={r[props.labelKey]} value={r.views} max={max()} color={PALETTE[i() % PALETTE.length]} />}</For>
    </Show>
  );
}

const HOUR_BANDS = [
  { c: "#3B82F6", l: "0-5h" },
  { c: "var(--color-success, #1D9E75)", l: "6-11h" },
  { c: "var(--color-primary)", l: "12-17h" },
  { c: "#A855F7", l: "18-23h" },
];

const hourColor = (h: number) => {
  if (h < 6) return "#3B82F6";
  if (h < 12) return "var(--color-success, #1D9E75)";
  if (h < 18) return "var(--color-primary)";
  return "#A855F7";
};

function AnalyticsDashboard(props: { data: any }) {
  const [analytics, setAnalytics] = createSignal<any>(untrack(() => props.data), { ownedWrite: true });
  const [days, setDays] = createSignal(30, { ownedWrite: true });
  const [site, setSite] = createSignal("", { ownedWrite: true });
  const a = (): Record<string, any> => analytics() || {};
  const kpis = () => a().kpis || {};
  const list = (key: string): any[] => a()[key] || [];

  const loadAll = (d = days(), s = site()) => {
    loopar.call("Analytics Dashboard", "view", {
      query: { days: d, site: s },
      success: (r) => setAnalytics(() => r.data),
    });
  };

  createEffect(() => [days(), site()] as const, ([d, s]) => { loadAll(d, s); });

  // Retroactive cleanup of own traffic: count first, confirm, then delete.
  // The platform operator (control plane) cleans every online tenant at once.
  const operator = () => !!a().operator;
  const purgeInternal = async () => {
    const scope = operator() ? { all_tenants: 1 } : {};
    const { purge: plan } = await loopar.call("Analytics Dashboard", "purgeInternal", { body: { ...scope, dry_run: 1 } });
    if (!plan?.total) {
      loopar.notify(__("No own traffic to clean"));
      return;
    }
    const perTenant = (plan.tenants || []).map((t) => `${t.name}: ${t.total}`).join("\n");
    loopar.confirm({
      title: __("Delete own traffic?"),
      content: () => (
        <div class="space-y-2 text-sm">
          <p>{__("{0} views will be permanently deleted ({1} while logged in, {2} anonymous from the same connections).", [plan.total, plan.flagged, plan.anonymous])}</p>
          <Show when={perTenant}><pre class="max-h-60 overflow-auto whitespace-pre-wrap text-xs">{perTenant}</pre></Show>
          <Show when={plan.skipped?.length > 0}><p class="text-xs text-muted-foreground">{__("Skipped (offline or without analytics): {0}", [plan.skipped.join(", ")])}</p></Show>
        </div>
      ),
    }, async () => {
      const { purge: done } = await loopar.call("Analytics Dashboard", "purgeInternal", { body: scope });
      loopar.notify(__("{0} views deleted", [done?.deleted ?? 0]));
      loadAll();
    });
  };

  // Server buckets hours in UTC; shift to the viewer's timezone (rounded to
  // the nearest hour) and fill the full 0-23 axis.
  const localHourly = () => {
    const tzOffsetH = Math.round(-new Date().getTimezoneOffset() / 60);
    const out = Array.from({ length: 24 }, (_, h) => ({ hour: h, views: 0 }));
    list("hourly").forEach((r) => {
      const h = ((Number(r.hour) + tzOffsetH) % 24 + 24) % 24;
      out[h].views += +r.views || 0;
    });
    return out;
  };

  return (
    <div class="space-y-4 p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-xl font-bold text-foreground">{__("Analytics")}</h2>
        <div class="flex items-center gap-1.5">
          <Show when={list("sites").length > 0}>
            <select
              class="rounded border border-border bg-background px-2 py-1 text-sm text-foreground"
              value={site()}
              onChange={(e) => setSite(e.currentTarget.value)}
              title={__("Site")}
            >
              <option value="">{__("All sites")}</option>
              <For each={list("sites")}>{(s: string) => <option value={s} selected={s === site()}>{s}</option>}</For>
            </select>
          </Show>
          <button
            type="button"
            onClick={purgeInternal}
            class="rounded border border-border bg-background px-2 py-1 text-sm text-muted-foreground hover:text-foreground"
            title={operator()
              ? __("Delete views recorded from your own connections, in every tenant")
              : __("Delete views recorded from your own connections")}
          >
            {operator() ? __("Clean own traffic (all tenants)") : __("Clean own traffic")}
          </button>
          <For each={DAYS_OPTIONS}>{(opt) => (
            <PeriodBtn label={opt.label} active={days() === opt.value} onClick={() => setDays(opt.value)} />
          )}</For>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label={__("Page Views")} value={kpis().total_views} diff={kpis().views_diff} />
        <KpiCard label={__("Unique Visitors")} value={kpis().unique_visitors} diff={kpis().visitors_diff} />
        <KpiCard label={__("Sessions")} value={kpis().sessions} diff={kpis().sessions_diff} />
        <KpiCard label={__("Unique Pages")} value={kpis().unique_pages} diff={null} />
      </div>

      <div class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <KpiCard label={__("Engaged Visits")} value={kpis().engaged_views} diff={kpis().engaged_diff} />
        <KpiCard label={__("Engaged Rate")} display={`${kpis().engaged_rate || 0}%`} />
        <KpiCard label={__("Avg Active Time")} display={fmtDuration(kpis().avg_active_seconds)} />
        <KpiCard label={__("Avg Scroll")} display={`${kpis().avg_scroll_depth || 0}%`} />
        <KpiCard label={__("Pages / Session")} display={`${kpis().pages_per_session || 0}`} />
        <KpiCard label={__("Bounce Rate")} display={`${kpis().bounce_rate || 0}%`} />
      </div>

      <Panel>
        <SectionTitle>{__("Daily visits")}</SectionTitle>
        <CartesianChart
          data={list("visits")}
          xKey="stat_date"
          height={220}
          legend
          series={[
            { key: "total_views", name: "Views", kind: "line", color: C.primary },
            { key: "unique_visitors", name: "Uniques", kind: "line", color: C.ring, dashed: true },
          ]}
        />
      </Panel>

      <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Panel>
          <SectionTitle>{__("Top pages")}</SectionTitle>
          <Ranking rows={list("pages")} labelKey="page" />
        </Panel>
        <Panel>
          <SectionTitle>{__("Top countries")}</SectionTitle>
          <Ranking rows={list("countries")} labelKey="country" />
        </Panel>
      </div>

      <div class="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Panel>
          <SectionTitle>{__("Devices")}</SectionTitle>
          <DonutChart data={list("devices")} valueKey="views" labelKey="device_type" colors={PALETTE} height={180} inner={0.66} legend />
        </Panel>

        <Panel>
          <SectionTitle>{__("Browsers")}</SectionTitle>
          <CartesianChart
            data={list("browsers")}
            xKey="browser"
            layout="horizontal"
            height={180}
            categoryWidth={68}
            series={[{ key: "views", name: "Views", kind: "bar", colorOf: (_row, i) => PALETTE[i % PALETTE.length] }]}
          />
        </Panel>

        <Panel>
          <SectionTitle>{__("Traffic sources")}</SectionTitle>
          <Ranking rows={list("referrers")} labelKey="source" />
        </Panel>
      </div>

      <Panel>
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <SectionTitle>{__("Traffic by hour of day")}</SectionTitle>
          <div class="flex gap-3 text-[10px] text-muted-foreground">
            <For each={HOUR_BANDS}>{(b) => (
              <span class="flex items-center gap-1">
                <span class="inline-block h-2 w-2 rounded-sm" style={{ "background-color": b.c }} />
                {b.l}
              </span>
            )}</For>
          </div>
        </div>
        <CartesianChart
          data={localHourly()}
          xKey="hour"
          height={160}
          formatLabel={(h) => `${h}h`}
          series={[{ key: "views", name: "Views", kind: "bar", colorOf: (row) => hourColor(row.hour) }]}
        />
      </Panel>

      <Panel>
        <SectionTitle>{__("Campaigns (UTM)")}</SectionTitle>
        <Show when={list("campaigns").length} fallback={<Empty />}>
          <table class="w-full text-xs">
            <thead>
              <tr class="text-left text-muted-foreground">
                <th class="py-1 font-medium">{__("Source")}</th>
                <th class="py-1 font-medium">{__("Medium")}</th>
                <th class="py-1 font-medium">{__("Campaign")}</th>
                <th class="py-1 text-right font-medium">{__("Views")}</th>
                <th class="py-1 text-right font-medium">{__("Sessions")}</th>
              </tr>
            </thead>
            <tbody>
              <For each={list("campaigns")}>{(c: any) => (
                <tr class="border-t border-border text-card-foreground">
                  <td class="py-1.5">{c.utm_source}</td>
                  <td class="py-1.5">{c.utm_medium || "—"}</td>
                  <td class="py-1.5">{c.utm_campaign || "—"}</td>
                  <td class="py-1.5 text-right font-semibold">{Number(c.views).toLocaleString()}</td>
                  <td class="py-1.5 text-right font-semibold">{Number(c.sessions).toLocaleString()}</td>
                </tr>
              )}</For>
            </tbody>
          </table>
        </Show>
      </Panel>
    </div>
  );
}

export default function AnalyticsDashboardPage() {
  const document = useDocument();
  return (
    <PageLayout>
      <AnalyticsDashboard data={document.Document?.data} />
    </PageLayout>
  );
}
