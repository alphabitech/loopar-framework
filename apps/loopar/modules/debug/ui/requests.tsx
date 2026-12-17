import { createEffect, createMemo, createSignal, For, Match, Show, Switch, untrack } from "solid-js";
import { cn } from "@cn/lib/utils";
import { AlertTriangleIcon, CopyIcon, DatabaseIcon, RepeatIcon, TimerIcon, XIcon } from "@@tools/icons";
import {
  debugCall, useDebugData, useDebugStream, prependRows, fmtTime, fmtDateTime, fmtMs, statusTone, durationTone,
  Pill, Panel, Empty, KeyValues, Select, fieldClass,
} from "./shared.tsx";
import { SqlCode, SqlToggle, Console } from "./code.tsx";
import { __ } from "loopar";

const STATUS_OPTIONS = [
  { value: "", label: "Any status" },
  { value: "2xx", label: "2xx" },
  { value: "3xx", label: "3xx" },
  { value: "4xx", label: "4xx" },
  { value: "5xx", label: "5xx" },
];
const METHOD_OPTIONS = [
  { value: "", label: "Any method" },
  { value: "GET", label: "GET" },
  { value: "POST", label: "POST" },
];

function QueryFlags(props: { row: any }) {
  return (
    <span class="inline-flex items-center gap-1">
      <Show when={props.row.slowQueries > 0}><Pill tone="warning" title={__("Slow queries")}><TimerIcon class="h-3 w-3" />{props.row.slowQueries}</Pill></Show>
      <Show when={props.row.repeatedQueries > 0}><Pill tone="danger" title={__("Same statement repeated (possible N+1)")}><RepeatIcon class="h-3 w-3" />N+1</Pill></Show>
      <Show when={props.row.duplicateQueries > 0}><Pill tone="warning" title={__("Identical duplicated queries")}><CopyIcon class="h-3 w-3" />{props.row.duplicateQueries}</Pill></Show>
    </span>
  );
}

/** Same filters the server applies, for rows that arrive over the socket. */
function matchesFilter(r?, f?) {
  if (f.q && !String(r.url || "").toLowerCase().includes(f.q.toLowerCase())) return false;
  if (f.method && r.method !== f.method) return false;
  if (f.minMs && (r.durationMs || 0) < Number(f.minMs)) return false;
  if (f.status && Math.floor((r.status || 0) / 100) !== Number(f.status[0])) return false;
  return true;
}

/** Network-tab style list of recorded requests, with filters. New ones stream in. */
export function RequestsPanel(props: { initial?: any; live: boolean; selectedId?: string; onSelect: (id: string) => void; refreshKey: number }) {
  const [filter, setFilter] = createSignal({ q: "", status: "", method: "", minMs: "" }, { ownedWrite: true });
  const query = createMemo(() => ({ limit: 100, ...Object.fromEntries(Object.entries(filter()).filter(([, v]) => v !== "")) }));
  const requests = useDebugData("requests", query, { deps: () => props.refreshKey });
  useDebugStream("requests", ({ rows }: Record<string, any> = {}) => {
    const fresh = (rows || []).filter((r) => matchesFilter(r, filter()));
    if (fresh.length) requests.setData((d) => prependRows(d, fresh, 300));
  }, () => props.live);
  const result = () => requests.data || props.initial || { rows: [], total: 0 };
  const set = (k: string) => (v: string) => setFilter((f) => ({ ...f, [k]: v }));

  return (
    <Panel
      title={`Requests · ${result().total ?? 0}`}
      bodyClass="p-0"
      actions={(
        <>
          <input class={cn(fieldClass, "w-48")} placeholder={__("URL contains…")} value={filter().q} onInput={(e) => set("q")(e.currentTarget.value)} />
          <Select value={filter().status} onChange={set("status")} options={STATUS_OPTIONS} />
          <Select value={filter().method} onChange={set("method")} options={METHOD_OPTIONS} />
          <input class={cn(fieldClass, "w-24")} type="number" min="0" placeholder={__("≥ ms")} value={filter().minMs} onInput={(e) => set("minMs")(e.currentTarget.value)} />
          <Show when={requests.loading}><span class="text-[11px] text-muted-foreground">{__("loading…")}</span></Show>
        </>
      )}
    >
      <Show when={result().rows?.length} fallback={<Empty>{__("No requests match. Use the desk in another tab and they show up here.")}</Empty>}>
        <div class="max-h-[70vh] overflow-auto">
          <table class="w-full table-fixed text-xs">
            <colgroup>
              <col class="w-20" />
              <col class="w-16" />
              <col />
              <col class="w-20" />
              <col class="w-20" />
              <col class="w-32" />
              <col class="w-28" />
            </colgroup>
            <thead class="sticky top-0 z-10 bg-card text-left text-muted-foreground">
              <tr class="border-b border-border">
                <th class="px-3 py-2 font-medium">{__("Time")}</th>
                <th class="px-2 py-2 font-medium">{__("Method")}</th>
                <th class="px-2 py-2 font-medium">{__("Request")}</th>
                <th class="px-2 py-2 font-medium">{__("Status")}</th>
                <th class="px-2 py-2 text-right font-medium">{__("Duration")}</th>
                <th class="px-2 py-2 text-right font-medium">{__("SQL")}</th>
                <th class="px-3 py-2 font-medium">{__("User")}</th>
              </tr>
            </thead>
            <tbody>
              {/* Keyed by id: a reload brings fresh objects for the same requests (recorded requests don't change). */}
              <For each={result().rows} keyed={(r: any) => r.id}>{(row) => { const r = untrack(row); return (
                <tr
                  onClick={() => props.onSelect(r.id)}
                  class={cn("cursor-pointer border-b border-border/60 hover:bg-accent/50", props.selectedId === r.id && "bg-accent")}
                >
                  <td class="px-3 py-1.5 font-mono text-muted-foreground">{fmtTime(r.at)}</td>
                  <td class="px-2 py-1.5"><Pill tone={r.method === "GET" ? "info" : "primary"}>{r.method}</Pill></td>
                  <td class="px-2 py-1.5">
                    <div class="truncate font-mono text-foreground" title={r.url}>{r.url}</div>
                    <Show when={r.document || r.action}>
                      <div class="truncate text-[11px] text-muted-foreground">{[r.workspace, r.document, r.action].filter(Boolean).join(" › ")}{r.ajax ? " · ajax" : ""}</div>
                    </Show>
                  </td>
                  <td class="px-2 py-1.5">
                    <span class="inline-flex items-center gap-1">
                      <Pill tone={statusTone(r.status)}>{r.status ?? "…"}</Pill>
                      <Show when={r.errorCount > 0}><AlertTriangleIcon class="h-3.5 w-3.5 text-red-500" /></Show>
                    </span>
                  </td>
                  <td class="px-2 py-1.5 text-right"><Pill tone={durationTone(r.durationMs)}>{fmtMs(r.durationMs)}</Pill></td>
                  <td class="px-2 py-1.5 text-right">
                    <span class="inline-flex items-center gap-1.5">
                      <QueryFlags row={r} />
                      <span class="font-mono">{r.queryCount}</span>
                    </span>
                  </td>
                  <td class="truncate px-3 py-1.5 text-muted-foreground" title={r.user || "guest"}>{r.user || "guest"}</td>
                </tr>
              ); }}</For>
            </tbody>
          </table>
        </div>
      </Show>
    </Panel>
  );
}

function Timeline(props: { queries: any[]; total?: number }) {
  const span = () => Math.max(props.total || 0, ...props.queries.map((q) => (q.offsetMs || 0) + (q.durationMs || 0)), 1);
  return (
    <div class="relative h-2 w-full overflow-hidden rounded bg-muted">
      <For each={props.queries}>{(q: any) => (
        <span
          class={cn("absolute top-0 h-2", q.error ? "bg-red-500" : q.durationMs >= 100 ? "bg-amber-500" : "bg-primary/70")}
          style={{ left: `${((q.offsetMs || 0) / span()) * 100}%`, width: `${Math.max(0.4, ((q.durationMs || 0) / span()) * 100)}%` }}
        />
      )}</For>
    </div>
  );
}

function QueryRow(props: { q: any; index: number; flagged: boolean }) {
  const [open, setOpen] = createSignal(false, { ownedWrite: true });
  const q = () => props.q;
  return (
    <li class="border-b border-border/60 py-2 last:border-0">
      <div role="button" tabindex={0} class="flex w-full cursor-pointer items-start gap-2 text-left" onClick={() => setOpen((o) => !o)}>
        <span class="w-8 shrink-0 pt-2 text-right font-mono text-[11px] text-muted-foreground">{props.index + 1}</span>
        <div class="min-w-0 flex-1"><SqlCode sql={q().sql} full={open()} class={q().error ? "border-red-500/50" : undefined} /></div>
        <span class="flex shrink-0 items-center gap-1 pt-1.5">
          <Show when={props.flagged}><Pill tone="danger">{__("repeated")}</Pill></Show>
          <Show when={q().tx}><Pill>{__("tx")}</Pill></Show>
          <Show when={q().late}><Pill title={__("Ran after the response was sent (after-hooks)")}>{__("late")}</Pill></Show>
          <Show when={q().rows !== null && q().rows !== undefined}><Pill>{q().rows} {__("rows")}</Pill></Show>
          <Pill tone={q().error ? "danger" : q().durationMs >= 100 ? "warning" : "muted"}>{fmtMs(q().durationMs)}</Pill>
        </span>
      </div>
      <Show when={q().error}><Console class="ml-10 mt-1" lines={[{ text: q().error, className: "text-red-400" }]} /></Show>
      <Show when={open()}>
        <div class="ml-10 mt-2">
          <KeyValues data={{ bindings: q().bindings, offset: fmtMs(q().offsetMs), method: q().method }} />
        </div>
      </Show>
    </li>
  );
}

function Tabs(props: { tabs: string[]; value: string; onChange: (tab: string) => void; counts: Record<string, any>; small?: boolean }) {
  return (
    <div class={cn("flex gap-1 border-b border-border", !props.small && "mb-3")}>
      <For each={props.tabs}>{(t) => (
        <button
          type="button"
          onClick={() => props.onChange(t)}
          class={cn("-mb-px border-b-2 px-3 text-xs", props.small ? "py-1" : "py-1.5", props.value === t ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
        >
          {__(t)}{props.counts[t] ? ` (${props.counts[t]})` : ""}
        </button>
      )}</For>
    </div>
  );
}

const DETAIL_TABS = ["Overview", "Queries", "Logs", "Errors"];

/** Everything recorded for one request (Yii-debug style sub-panels). */
export function RequestDetail(props: { id: string; onClose: () => void }) {
  const [tab, setTab] = createSignal("Overview", { ownedWrite: true });
  // A request id from before a restart is gone (the buffer is in memory): the
  // panel says so, no global error notice.
  const detail = useDebugData("request", () => ({ id: props.id }), { notifyError: false });
  const r = () => detail.data?.request;
  createEffect(() => props.id, () => { setTab("Overview"); });

  const close = <button type="button" onClick={() => props.onClose()} class="rounded p-1 hover:bg-accent"><XIcon class="h-4 w-4" /></button>;

  return (
    <Switch>
      <Match when={detail.loading && !r()}>
        <Panel title={__("Request")}><Empty>{__("Loading…")}</Empty></Panel>
      </Match>
      <Match when={detail.error || !r()}>
        <Panel title={__("Request")} actions={close}><Empty>{detail.error?.message || __("Request not found (the buffer keeps the latest ones only).")}</Empty></Panel>
      </Match>
      <Match when={r()}>
        {(req) => {
          const repeated = () => new Set((req().analysis?.repeated || []).map((x) => x.sql));
          const counts = () => ({ Queries: req().queryCount, Logs: req().logCount, Errors: req().errorCount });
          return (
            <Panel
              title={`${req().method} · ${req().status}`}
              actions={(
                <>
                  <span class="font-mono text-[11px] text-muted-foreground">{req().id}</span>
                  {close}
                </>
              )}
            >
              <div class="mb-3 break-all font-mono text-xs text-foreground">{req().url}</div>
              <div class="mb-3 flex flex-wrap gap-2">
                <Pill tone={statusTone(req().status)}>{req().status}</Pill>
                <Pill tone={durationTone(req().durationMs)}><TimerIcon class="h-3 w-3" />{fmtMs(req().durationMs)}</Pill>
                <Pill><DatabaseIcon class="h-3 w-3" />{req().queryCount} {__("queries ·")} {fmtMs(req().queryMs)}</Pill>
                <QueryFlags row={req()} />
                <Show when={req().user}><Pill tone="primary">{req().user}</Pill></Show>
              </div>

              <Tabs tabs={DETAIL_TABS} value={tab()} onChange={setTab} counts={counts()} />

              <Switch>
                <Match when={tab() === "Overview"}>
                  <div class="space-y-4">
                    <KeyValues data={{ at: req().at, ...req().route, ajax: req().ajax, ip: req().ip, tenant: req().tenant, response: req().response?.type, size: req().response?.size }} />
                    <div><h4 class="mb-1 text-xs font-semibold text-muted-foreground">{__("Query params")}</h4><KeyValues data={req().params?.query} /></div>
                    <div><h4 class="mb-1 text-xs font-semibold text-muted-foreground">{__("Body (redacted)")}</h4><KeyValues data={req().params?.body} /></div>
                    <div><h4 class="mb-1 text-xs font-semibold text-muted-foreground">{__("Headers")}</h4><KeyValues data={req().headers} /></div>
                  </div>
                </Match>

                <Match when={tab() === "Queries"}>
                  <div class="space-y-3">
                    <Timeline queries={req().queries} total={req().durationMs} />
                    <Show when={req().analysis?.repeated?.length > 0}>
                      <div class="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs">
                        <strong>{__("Possible N+1:")}</strong>
                        <ul class="mt-1 space-y-1">
                          <For each={req().analysis.repeated}>{(x: any) => <li class="flex items-start gap-2"><span class="pt-2 font-mono">{x.count}×</span><SqlToggle sql={x.sql} class="flex-1" /></li>}</For>
                        </ul>
                      </div>
                    </Show>
                    <Show when={req().analysis?.duplicates?.length > 0}>
                      <div class="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs">
                        <strong>{__("Identical duplicates:")}</strong>
                        <ul class="mt-1 space-y-1">
                          <For each={req().analysis.duplicates}>{(x: any) => <li class="flex items-start gap-2"><span class="pt-2 font-mono">{x.count}×</span><div class="min-w-0 flex-1"><SqlToggle sql={x.sql} /><div class="mt-0.5 font-mono text-[11px] text-muted-foreground">{JSON.stringify(x.bindings)}</div></div></li>}</For>
                        </ul>
                      </div>
                    </Show>
                    <Show when={req().queries.length} fallback={<Empty>{__("No SQL.")}</Empty>}>
                      <ol><For each={req().queries}>{(q: any, i) => <QueryRow q={q} index={i()} flagged={repeated().has(q.sql)} />}</For></ol>
                    </Show>
                    <Show when={req().droppedQueries > 0}><div class="text-xs text-muted-foreground">+{req().droppedQueries} {__("more not kept.")}</div></Show>
                  </div>
                </Match>

                <Match when={tab() === "Logs"}>
                  <Show when={req().logs.length} fallback={<Empty>{__("Nothing logged.")}</Empty>}><LogLines rows={req().logs} /></Show>
                </Match>

                <Match when={tab() === "Errors"}>
                  <Show when={req().errors.length} fallback={<Empty>{__("No errors.")}</Empty>}><ErrorList rows={req().errors} /></Show>
                </Match>
              </Switch>
            </Panel>
          );
        }}
      </Match>
    </Switch>
  );
}

const LEVEL_COLOR = { error: "text-red-400", warn: "text-amber-300", info: "text-sky-300", debug: "text-zinc-500", log: "text-zinc-400" };

const shortFile = (file?) => String(file || "").split("/").slice(-2).join("/");
const siteLabel = (s?) => (s?.file ? `${shortFile(s.file)}:${s.line}` : null);
const siteTitle = (s?) => (s?.file ? `${s.fn ? `${s.fn} · ` : ""}${s.file}:${s.line}:${s.col}` : undefined);

/** Console-style log tail: time, level, text (multi-line kept), where it was logged from, link to the request. */
export function LogLines(props: { rows: any[]; onOpenRequest?: (id: string) => void }) {
  return (
    <div class="min-w-0 max-w-full overflow-hidden rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs leading-relaxed text-zinc-200">
      <For each={props.rows}>{(l: any) => <LogLine l={l} onOpenRequest={props.onOpenRequest} />}</For>
    </div>
  );
}

function LogLine(props: { l: any; onOpenRequest?: (id: string) => void }) {
  const [open, setOpen] = createSignal(false, { ownedWrite: true });
  const l = () => props.l;
  const site = () => siteLabel(l().site);
  return (
    <div class="border-b border-zinc-900 py-0.5 last:border-0">
      <div class="flex gap-3">
        <span class="shrink-0 select-none text-zinc-500">{fmtTime(l().at)}</span>
        <span class={cn("w-10 shrink-0 select-none uppercase", LEVEL_COLOR[l().level])}>{l().level}</span>
        <span class={cn("min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]", l().level === "error" && "text-red-300")}>{l().text}</span>
        <Show when={l().stack}>
          <button type="button" class="shrink-0 text-amber-300 hover:underline" onClick={() => setOpen((o) => !o)}>{open() ? __("hide stack") : __("stack")}</button>
        </Show>
        <Show when={site()}><span class="max-w-[16rem] shrink-0 truncate text-zinc-500" title={siteTitle(l().site)}>{site()}</span></Show>
        <Show when={l().jobId}><span class="shrink-0 text-violet-300" title={l().job || l().jobId}>{__("job")}</span></Show>
        <Show when={props.onOpenRequest && l().requestId}>
          <button type="button" class="shrink-0 text-sky-400 hover:underline" onClick={() => props.onOpenRequest(l().requestId)}>{__("request")}</button>
        </Show>
      </div>
      <Show when={open() && l().stack}><StackView stack={l().stack} class="my-1" /></Show>
    </div>
  );
}

export function ErrorList(props: { rows: any[]; onOpenRequest?: (id: string) => void }) {
  return (
    <ul class="space-y-2">
      <For each={props.rows}>{(e: any) => <ErrorItem e={e} onOpenRequest={props.onOpenRequest} />}</For>
    </ul>
  );
}

/** Source lines around the origin, the failing line marked. */
function CodeFrame(props: { frame?: any }) {
  const lines = () => {
    const frame = props.frame;
    const width = String(frame.start + frame.lines.length - 1).length;
    return frame.lines.map((text, i) => {
      const n = frame.start + i;
      const hit = n === frame.line;
      return {
        prefix: `${hit ? ">" : " "} ${String(n).padStart(width, " ")}`,
        text,
        className: hit ? "bg-red-500/15 text-red-200" : "text-zinc-400",
      };
    });
  };
  return <Show when={props.frame?.lines?.length}><Console maxHeight="max-h-72" lines={lines()} /></Show>;
}

const INTERNAL_FRAME = /node:internal|node_modules|\(node:|^\s+at .*\(<anonymous>\)/;
const isInternal = (l: string) => /^\s+at\s/.test(l) && INTERNAL_FRAME.test(l);

/** A stack with framework/Node internals folded away (one click shows them). */
function StackView(props: { stack?: string; class?: string }) {
  const [all, setAll] = createSignal(false, { ownedWrite: true });
  const lines = () => String(props.stack || "").split("\n");
  const hidden = () => lines().filter(isInternal).length;
  const shown = () => (all() ? lines() : lines().filter((l) => !isInternal(l)));
  return (
    <div class={props.class}>
      <Console lines={shown()} />
      <Show when={hidden() > 0}>
        <button type="button" class="mt-1 text-[11px] text-muted-foreground hover:text-foreground hover:underline" onClick={() => setAll((a) => !a)}>
          {all() ? __("Hide internal frames") : `${__("Show internal frames")} (${hidden()})`}
        </button>
      </Show>
    </div>
  );
}

function OriginLine(props: { origin?: any }) {
  return (
    <Show when={props.origin?.file}>
      <div class="font-mono text-xs">
        <span class="text-muted-foreground">{props.origin.reportedFrom ? __("reported from") : __("at")} </span>
        <span class="text-foreground" title={siteTitle(props.origin)}>{props.origin.file}:{props.origin.line}:{props.origin.col}</span>
        <Show when={props.origin.fn}><span class="text-muted-foreground"> · {props.origin.fn}</span></Show>
      </div>
    </Show>
  );
}

/** What ran before the error in the same request / job: SQL and log lines, oldest first. */
function Trail(props: { events?: any[]; e: any }) {
  const lines = () => {
    const events = props.events;
    const e = props.e;
    const t0 = Date.parse(events[0].at);
    const rel = (at?) => {
      const t = Date.parse(at);
      return Number.isFinite(t) && Number.isFinite(t0) ? `+${fmtMs(t - t0)}` : fmtTime(at);
    };
    const out = events.map((ev) => ({
      prefix: `${rel(ev.at).padStart(10, " ")} ${ev.kind === "sql" ? "SQL " : (ev.level || "log").toUpperCase().padEnd(4, " ")}`,
      text: ev.kind === "sql"
        ? `${ev.text.replace(/\s+/g, " ")}${ev.durationMs != null ? `  · ${fmtMs(ev.durationMs)}` : ""}${ev.rows != null ? ` · ${ev.rows} rows` : ""}${ev.error ? `\n✖ ${ev.error}` : ""}`
        : `${ev.text}${ev.site ? `   ← ${ev.site}` : ""}`,
      className: ev.error || ev.level === "error" ? "text-red-300" : ev.kind === "sql" ? "text-sky-200" : ev.level === "warn" ? "text-amber-300" : "text-zinc-300",
    }));
    out.push({ prefix: `${rel(e.at).padStart(10, " ")} ✖   `, text: `${e.name ? `${e.name}: ` : ""}${e.text}`, className: "font-semibold text-red-400" });
    return out;
  };
  return (
    <Show when={props.events?.length} fallback={<Empty>{__("Nothing recorded before the error in this context.")}</Empty>}>
      <Console lines={lines()} maxHeight="max-h-96" />
    </Show>
  );
}

const ERROR_TABS = ["Origin", "Trail", "Stack", "Causes", "Context"];

function ErrorDetail(props: { e: any; onOpenRequest?: (id: string) => void }) {
  const e = () => props.e;
  const [tab, setTab] = createSignal(e().origin || e().codeFrame ? "Origin" : "Stack", { ownedWrite: true });
  const counts = () => ({ Trail: e().trail?.length, Causes: e().causes?.length });
  const tabs = () => ERROR_TABS.filter((t) => t !== "Causes" || e().causes?.length);
  const route = () => (e().route ? [e().route.workspace, e().route.document, e().route.action, e().route.name].filter(Boolean).join(" › ") : null);

  return (
    <div class="mt-2 space-y-2">
      <Tabs tabs={tabs()} value={tab()} onChange={setTab} counts={counts()} small />

      <Switch>
        <Match when={tab() === "Origin"}>
          <div class="space-y-2">
            <Show when={e().origin} fallback={<Empty>{__("No frame of the project's code in the stack.")}</Empty>}><OriginLine origin={e().origin} /></Show>
            <CodeFrame frame={e().codeFrame} />
            <Show when={e().title}><div class="text-xs text-muted-foreground">{__("title:")} {e().title}</div></Show>
            <Show when={e().code}><div class="text-xs text-muted-foreground">{__("code:")} <span class="font-mono">{e().code}</span></div></Show>
          </div>
        </Match>

        <Match when={tab() === "Trail"}><Trail events={e().trail} e={e()} /></Match>

        <Match when={tab() === "Stack"}>
          <Show when={e().stack} fallback={<Console lines={[e().text]} />}><StackView stack={e().stack} /></Show>
        </Match>

        <Match when={tab() === "Causes"}>
          <ol class="space-y-3">
            <For each={e().causes}>{(c: any) => (
              <li class="space-y-1">
                <div class="text-xs font-medium text-foreground"><span class="text-muted-foreground">{__("caused by")} </span>{c.name ? `${c.name}: ` : ""}{c.text}</div>
                <OriginLine origin={c.origin} />
                <CodeFrame frame={c.codeFrame} />
                <Show when={c.stack}><StackView stack={c.stack} /></Show>
              </li>
            )}</For>
          </ol>
        </Match>

        <Match when={tab() === "Context"}>
          <KeyValues data={{
            source: e().source,
            status: e().status,
            at: fmtDateTime(e().at),
            user: e().user || "guest",
            request: e().url ? `${e().method} ${e().url}` : null,
            route: route(),
            job: e().job ? `${e().job.title} (${e().job.kind})` : null,
            "error id": e().id,
          }} />
        </Match>
      </Switch>

      <div class="flex gap-3 text-xs">
        <span class="text-muted-foreground">{__("source:")} {e().source}</span>
        <Show when={e().job}><span class="text-violet-500">{__("job:")} {e().job.title}</span></Show>
        <Show when={props.onOpenRequest && e().requestId}>
          <button type="button" class="text-primary hover:underline" onClick={() => props.onOpenRequest(e().requestId)}>{__("open request")}</button>
        </Show>
      </div>
    </div>
  );
}

function ErrorItem(props: { e: any; onOpenRequest?: (id: string) => void }) {
  const [open, setOpen] = createSignal(false, { ownedWrite: true });
  const e = () => props.e;
  const where = () => siteLabel(e().origin);
  return (
    <li class="rounded-md border border-border p-2">
      <button type="button" class="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpen((o) => !o)}>
        <Pill tone={e().level === "error" ? "danger" : "warning"}>{e().status}</Pill>
        <span class="font-mono text-[11px] text-muted-foreground">{fmtTime(e().at)}</span>
        <span class="flex-1 truncate text-xs font-medium text-foreground">{e().name ? `${e().name}: ` : ""}{e().text}</span>
        <Show when={where()}><span class="max-w-[18rem] truncate font-mono text-[11px] text-amber-600 dark:text-amber-300" title={siteTitle(e().origin)}>{where()}</span></Show>
        <Show
          when={e().job}
          fallback={<Show when={e().url}><span class="max-w-[16rem] truncate font-mono text-[11px] text-muted-foreground">{e().method} {e().url}</span></Show>}
        >
          <span class="max-w-[16rem] truncate text-[11px] text-violet-500">{__("job")} · {e().job.title}</span>
        </Show>
      </button>
      <Show when={open()}><ErrorDetail e={e()} onOpenRequest={props.onOpenRequest} /></Show>
    </li>
  );
}

export async function clearBuffer() {
  return await debugCall("clear");
}
