import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { cn } from "@cn/lib/utils";
import {
  useDebugData, useDebugStream, prependRows, fmtTime, fmtMs, fmtDuration, fmtDateTime, Pill, Panel, Empty, KeyValues, Select, fieldClass,
} from "./shared.tsx";
import { LogLines, ErrorList } from "./requests.tsx";
import { SqlToggle } from "./code.tsx";
import { __ } from "loopar";

type PanelProps = { live: boolean; refreshKey: number; onOpenRequest: (id: string) => void };

/** SQL across the buffered requests (aggregated server-side: re-read when new requests stream in). */
export function DatabasePanel(props: PanelProps) {
  const queries = useDebugData("queries", { limit: 50 }, { deps: () => props.refreshKey });
  let pending: any = null;
  useDebugStream("requests", () => {
    pending ??= setTimeout(() => { pending = null; queries.reload({ quiet: true }); }, 2000);
  }, () => props.live);
  onCleanup(() => clearTimeout(pending));
  const q = () => queries.data?.queries || { statements: [], slowest: [], failed: [], background: [] };

  return (
    <div class="space-y-4">
      <Panel title={__("Statements by total time")} bodyClass="p-0">
        <Show when={q().statements.length} fallback={<Empty />}>
          <div class="max-h-[50vh] overflow-auto">
            {/* Fixed layout: the statement takes the free width, the numbers keep a narrow column each. */}
            <table class="w-full table-fixed text-xs">
              <colgroup>
                <col />
                <col class="w-16" />
                <col class="w-20" />
                <col class="w-20" />
                <col class="w-20" />
                <col class="w-20" />
              </colgroup>
              <thead class="sticky top-0 z-10 bg-card text-left text-muted-foreground">
                <tr class="border-b border-border">
                  <th class="px-3 py-2 font-medium">{__("Statement")}</th>
                  <th class="px-2 py-2 text-right font-medium">{__("Count")}</th>
                  <th class="px-2 py-2 text-right font-medium">{__("Requests")}</th>
                  <th class="px-2 py-2 text-right font-medium">{__("Total")}</th>
                  <th class="px-2 py-2 text-right font-medium">{__("Avg")}</th>
                  <th class="px-3 py-2 text-right font-medium">{__("Max")}</th>
                </tr>
              </thead>
              <tbody>
                <For each={q().statements}>{(s: any) => (
                  <tr class="border-b border-border/60 align-top">
                    <td class="px-3 py-1.5"><SqlToggle sql={s.sql} class="w-full" /><Show when={s.errors > 0}><Pill tone="danger" class="mt-1">{s.errors} {__("failed")}</Pill></Show></td>
                    <td class="px-2 py-2.5 text-right font-mono">{s.count}</td>
                    <td class="px-2 py-2.5 text-right font-mono">{s.requests}</td>
                    <td class="px-2 py-2.5 text-right font-mono">{fmtMs(s.totalMs)}</td>
                    <td class="px-2 py-2.5 text-right font-mono">{fmtMs(s.avgMs)}</td>
                    <td class="px-3 py-2.5 text-right font-mono">{fmtMs(s.maxMs)}</td>
                  </tr>
                )}</For>
              </tbody>
            </table>
          </div>
        </Show>
      </Panel>

      <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title={__("Slowest runs")}>
          <Show when={q().slowest.length} fallback={<Empty />}>
            <ul class="divide-y divide-border/60 text-xs">
              <For each={q().slowest.slice(0, 20)}>{(r: any) => (
                <li class="flex items-start gap-2 py-1.5">
                  <Pill tone={r.durationMs >= 100 ? "warning" : "muted"} class="mt-1.5">{fmtMs(r.durationMs)}</Pill>
                  <SqlToggle sql={r.sql} class="flex-1" />
                  <button type="button" class="shrink-0 text-primary hover:underline" onClick={() => props.onOpenRequest(r.requestId)}>{__("request")}</button>
                </li>
              )}</For>
            </ul>
          </Show>
        </Panel>
        <Panel title={__("Failed queries")}>
          <Show when={q().failed.length} fallback={<Empty>{__("No failed queries.")}</Empty>}>
            <ul class="divide-y divide-border/60 text-xs">
              <For each={q().failed}>{(r: any) => (
                <li class="py-1.5">
                  <SqlToggle sql={r.sql} />
                  <div class="mt-1 font-mono text-red-600 dark:text-red-400">{r.error}</div>
                  <button type="button" class="text-primary hover:underline" onClick={() => props.onOpenRequest(r.requestId)}>{__("request")}</button>
                </li>
              )}</For>
            </ul>
          </Show>
        </Panel>
      </div>

      <Panel title={__("Background (outside a request: jobs, hooks after boot…)")}>
        <Show when={q().background.length} fallback={<Empty>{__("No background queries.")}</Empty>}>
          <ul class="divide-y divide-border/60 text-xs">
            <For each={q().background}>{(r: any) => (
              <li class="flex items-start gap-2 py-1.5">
                <span class="shrink-0 font-mono text-muted-foreground">{fmtTime(r.at)}</span>
                <Pill tone={r.error ? "danger" : "muted"} class="mt-1.5">{fmtMs(r.durationMs)}</Pill>
                <SqlToggle sql={r.sql} class="flex-1" />
              </li>
            )}</For>
          </ul>
        </Show>
      </Panel>
    </div>
  );
}

// What the log files can tell apart: stderr errors / warnings, stdout lines.
const LEVELS = ["error", "warn", "log"];

export function LogsPanel(props: PanelProps) {
  const [levels, setLevels] = createSignal(new Set(LEVELS), { ownedWrite: true });
  const [q, setQ] = createSignal("", { ownedWrite: true });
  const query = createMemo(() => ({ limit: 500, level: [...levels()].join(","), ...(q() ? { q: q() } : {}) }));
  const logs = useDebugData("logs", query, { deps: () => props.refreshKey });
  useDebugStream("logs", ({ rows }: Record<string, any> = {}) => {
    const text = q().toLowerCase();
    const fresh = (rows || []).filter((l) => levels().has(l.level) && (!text || String(l.text).toLowerCase().includes(text)));
    if (fresh.length) logs.setData((d) => prependRows(d, fresh, 500));
  }, () => props.live);
  const toggle = (l: string) => setLevels((s) => { const n = new Set(s); n.has(l) ? n.delete(l) : n.add(l); return n; });

  return (
    <Panel
      title={`Logs · ${logs.data?.total ?? 0}`}
      actions={(
        <>
          <For each={LEVELS}>{(l) => (
            <button type="button" onClick={() => toggle(l)} class={cn("rounded-md border px-2 py-1 text-[11px]", levels().has(l) ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground")}>{l}</button>
          )}</For>
          <input class={cn(fieldClass, "w-48")} placeholder={__("Text contains…")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
        </>
      )}
    >
      <Show
        when={logs.data?.rows?.length}
        fallback={<Empty>{logs.data && logs.data.source === null ? __("The server's log files are not available (the core is not running under the supervisor).") : __("No log lines.")}</Empty>}
      >
        <div class="max-h-[70vh] overflow-auto"><LogLines rows={logs.data.rows} onOpenRequest={props.onOpenRequest} /></div>
      </Show>
    </Panel>
  );
}

export function ErrorsPanel(props: PanelProps) {
  const [level, setLevel] = createSignal("error", { ownedWrite: true });
  const errors = useDebugData("errors", () => (level() ? { level: level(), limit: 200 } : { limit: 200 }), { deps: () => props.refreshKey });
  useDebugStream("errors", ({ rows }: Record<string, any> = {}) => {
    const fresh = (rows || []).filter((e) => !level() || e.level === level());
    if (fresh.length) errors.setData((d) => prependRows(d, fresh, 200));
  }, () => props.live);
  return (
    <Panel
      title={`Errors · ${errors.data?.total ?? 0}`}
      actions={<Select value={level()} onChange={setLevel} options={[{ value: "error", label: "5xx (errors)" }, { value: "warning", label: "4xx (warnings)" }, { value: "", label: "All" }]} />}
    >
      <Show when={errors.data?.rows?.length} fallback={<Empty>{__("No errors recorded.")}</Empty>}>
        <ErrorList rows={errors.data.rows} onOpenRequest={props.onOpenRequest} />
      </Show>
    </Panel>
  );
}

export function StatusPanel(props: { initial?: any; refreshKey: number }) {
  const status = useDebugData("status", {}, { deps: () => props.refreshKey });
  const s = () => status.data?.info || props.initial;
  const f = (): Record<string, any> => s()?.framework || {};
  const t = (): Record<string, any> => s()?.tenant || {};
  const c = (): Record<string, any> => s()?.collector || {};

  return (
    <Show when={s()} fallback={<Empty>{__("Loading…")}</Empty>}>
      <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title={__("Framework")}>
          <KeyValues data={{
            version: `${f().name} ${f().version} (loopar ${f().looparPackage})`,
            mode: f().mode,
            serving: f().servingDist ? "prebuilt dist" : "Vite (dev)",
            build: f().build,
            runtime: f().runtime,
            platform: f().platform,
            pid: f().pid,
            uptime: fmtDuration(f().uptimeSec),
            memory: f().memory ? `rss ${f().memory.rssMb} MB · heap ${f().memory.heapUsedMb}/${f().memory.heapTotalMb} MB` : null,
            load: f().loadavg?.join(" · "),
            cpus: f().cpus,
            port: f().port,
            redis: f().redis ? "on" : "off",
            debugger: f().debug ? "recording" : "off",
          }} />
        </Panel>
        <Panel title={__("Tenant")}>
          <KeyValues data={{
            name: t().name,
            domain: t().domain,
            website: t().website,
            installed: t().installed,
            database: t().db ? `${t().db.dialect} · ${t().db.database}` : null,
            "db server": t().dbServerInitialized,
            "db initialized": t().dbInitialized,
          }} />
        </Panel>
        <Panel title={__("Apps")} bodyClass="p-0">
          <Show when={s().apps?.length} fallback={<Empty>{__("No apps.")}</Empty>}>
            <table class="w-full text-xs">
              <thead class="text-left text-muted-foreground">
                <tr class="border-b border-border"><th class="px-3 py-2 font-medium">{__("App")}</th><th class="px-2 py-2 font-medium">{__("Installed")}</th><th class="px-2 py-2 font-medium">{__("On disk")}</th><th class="px-2 py-2 font-medium" /></tr>
              </thead>
              <tbody>
                <For each={s().apps}>{(a: any) => (
                  <tr class="border-b border-border/60">
                    <td class="px-3 py-1.5 font-medium">{a.name}</td>
                    <td class="px-2 py-1.5 font-mono">{a.installedVersion ?? "—"}</td>
                    <td class="px-2 py-1.5 font-mono">{a.availableVersion ?? (a.onDisk ? "—" : "missing")}</td>
                    <td class="px-2 py-1.5"><Show when={a.updatePending}><Pill tone="warning">{__("update pending")}</Pill></Show></td>
                  </tr>
                )}</For>
              </tbody>
            </table>
          </Show>
        </Panel>
        <Panel title={__("Backups")}>
          <KeyValues data={{
            "last backup": s().backup?.last ? `${fmtDateTime(s().backup.last.at)} (${s().backup.last.kind})` : "none",
            "last scheduled": s().backup?.lastScheduled ? fmtDateTime(s().backup.lastScheduled) : "none",
            "kept on this server": s().backup?.count ?? 0,
          }} />
        </Panel>
        <Panel title={__("Collector")}>
          <KeyValues data={{
            state: c().enabled ? "recording" : "off",
            "buffer since": fmtDateTime(c().since),
            requests: `${c().requests} (keeps ${c().limits?.requests})`,
            "log lines": c().logs,
            errors: c().errors,
            warnings: c().warnings,
            "background queries": c().backgroundQueries,
            "slow query ≥": c().limits ? `${c().limits.slowQueryMs} ms` : null,
          }} />
        </Panel>
      </div>
    </Show>
  );
}
