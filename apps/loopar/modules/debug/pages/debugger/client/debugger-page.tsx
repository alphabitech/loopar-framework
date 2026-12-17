import { createEffect, createSignal, For, Match, onSettled, Show, Switch } from "solid-js";
import { useDocument } from "@loopar/document";
import { PageLayout } from "@loopar/page";
import { Button } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { BugIcon, PauseIcon, PlayIcon, RefreshCwIcon, Trash2Icon } from "@@tools/icons";
import { Pill, fmtDuration } from "../../../ui/shared.tsx";
import { RequestsPanel, RequestDetail, clearBuffer } from "../../../ui/requests.tsx";
import { DatabasePanel, LogsPanel, ErrorsPanel, StatusPanel } from "../../../ui/panels.tsx";
import { TestsPanel } from "../../../ui/tests.tsx";
import { ApiPanel } from "../../../ui/tokens.tsx";
import { __ } from "loopar";

const TABS = [
  { key: "requests", label: "Requests" },
  { key: "database", label: "Database" },
  { key: "logs", label: "Logs" },
  { key: "errors", label: "Errors" },
  { key: "status", label: "Status" },
  { key: "tests", label: "Tests" },
  { key: "api", label: "API access" },
];

const LIVE_TABS = new Set(["requests", "database", "logs", "errors"]);

/** ?tab=…&request=… keep the view shareable/reloadable (desk list state lives in the URL too). */
function readUrlState() {
  if (typeof window === "undefined") return {};
  const p = new URLSearchParams(window.location.search);
  return { tab: p.get("tab") || undefined, request: p.get("request") || undefined };
}

function writeUrlState({ tab, request }: Record<string, any>) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  tab && tab !== "requests" ? url.searchParams.set("tab", tab) : url.searchParams.delete("tab");
  request ? url.searchParams.set("request", request) : url.searchParams.delete("request");
  window.history.replaceState(window.history.state, "", url);
}

function Debugger(props: { data?: any }) {
  // Defaults on the first render (same as SSR, no hydration mismatch); the
  // URL state is applied right after mount.
  const [tab, setTab] = createSignal("requests", { ownedWrite: true });
  const [selected, setSelected] = createSignal<string | null>(null, { ownedWrite: true });
  const [urlRead, setUrlRead] = createSignal(false, { ownedWrite: true });
  const [live, setLive] = createSignal(true, { ownedWrite: true });
  const [refreshKey, setRefreshKey] = createSignal(0, { ownedWrite: true });
  const enabled = () => props.data?.enabled;
  const f = (): Record<string, any> => props.data?.status?.framework || {};

  onSettled(() => {
    const initial = readUrlState();
    if (TABS.some((t) => t.key === initial.tab)) setTab(initial.tab);
    if (initial.request) setSelected(initial.request);
    setUrlRead(true);
  });

  createEffect(
    () => ({ read: urlRead(), tab: tab(), request: selected() }),
    ({ read, tab, request }) => { if (read) writeUrlState({ tab, request }); },
  );

  const openRequest = (id?: string) => {
    if (!id) return;
    setSelected(id);
    setTab("requests");
  };

  return (
    <div class="flex flex-col gap-4 p-1">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <BugIcon class="h-6 w-6 text-primary" />
          <div>
            <h1 class="text-xl font-bold text-foreground">{__("Debugger")}</h1>
            <div class="mt-0.5 flex flex-wrap gap-1.5">
              <Pill tone={enabled() ? "success" : "muted"}>{enabled() ? "recording" : "off"}</Pill>
              <Pill tone={f().mode === "production" ? "warning" : "info"}>{f().mode}</Pill>
              <Show when={f().build}><Pill>{__("build")} {f().build}</Pill></Show>
              <Pill>{f().name} {f().version}</Pill>
              <Pill>{f().runtime}</Pill>
              <Pill>{__("up")} {fmtDuration(f().uptimeSec)}</Pill>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <Show when={LIVE_TABS.has(tab())}>
            <Button size="sm" variant={live() ? "secondary" : "outline"} onClick={() => setLive((l) => !l)} title={__("New requests, logs and errors stream in over the realtime socket")}>
              <Show when={live()} fallback={<PlayIcon class="mr-1 h-3.5 w-3.5" />}><PauseIcon class="mr-1 h-3.5 w-3.5" /></Show>{live() ? "Live" : "Paused"}
            </Button>
          </Show>
          <Button size="sm" variant="outline" onClick={() => setRefreshKey((k) => k + 1)}><RefreshCwIcon class="mr-1 h-3.5 w-3.5" />{__("Refresh")}</Button>
          <Button size="sm" variant="outline" onClick={async () => { await clearBuffer().catch(() => {}); setSelected(null); setRefreshKey((k) => k + 1); }}>
            <Trash2Icon class="mr-1 h-3.5 w-3.5" />{__("Clear")}
          </Button>
        </div>
      </header>

      <Show when={!enabled()}>
        <div class="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
          {__("The collector is off (the default in production). To record requests, SQL, logs and errors set")}
          <code class="mx-1 rounded bg-background px-1">"debug": true</code> {__("in")} <code class="rounded bg-background px-1">config/core.json</code>
          {__("(or")} <code class="rounded bg-background px-1">LOOPAR_DEBUG=1</code>{__(") and restart the core. Status, Tests and API access work regardless.")}
        </div>
      </Show>

      <nav class="flex flex-wrap gap-1 border-b border-border">
        <For each={TABS}>{(t) => (
          <button
            type="button"
            onClick={() => setTab(t.key)}
            class={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab() === t.key ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </button>
        )}</For>
      </nav>

      <Switch>
        <Match when={tab() === "requests"}>
          <div class={cn("grid gap-4", selected() && "2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]")}>
            <RequestsPanel initial={props.data?.requests} live={live()} selectedId={selected()} onSelect={setSelected} refreshKey={refreshKey()} />
            <Show when={selected()}><RequestDetail id={selected()} onClose={() => setSelected(null)} /></Show>
          </div>
        </Match>
        <Match when={tab() === "database"}><DatabasePanel live={live()} refreshKey={refreshKey()} onOpenRequest={openRequest} /></Match>
        <Match when={tab() === "logs"}><LogsPanel live={live()} refreshKey={refreshKey()} onOpenRequest={openRequest} /></Match>
        <Match when={tab() === "errors"}><ErrorsPanel live={live()} refreshKey={refreshKey()} onOpenRequest={openRequest} /></Match>
        <Match when={tab() === "status"}><StatusPanel initial={props.data?.status} refreshKey={refreshKey()} /></Match>
        <Match when={tab() === "tests"}><TestsPanel /></Match>
        <Match when={tab() === "api"}><ApiPanel /></Match>
      </Switch>
    </div>
  );
}

export default function DebuggerPage() {
  const document = useDocument();
  return (
    <PageLayout>
      <Debugger data={document.Document?.data} />
    </PageLayout>
  );
}
