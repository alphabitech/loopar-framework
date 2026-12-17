import { createEffect, createMemo, createSignal, For, Match, onSettled, Show, Switch } from "solid-js";
import { cn } from "@cn/lib/utils";
import { Button } from "@cn/components/ui/button";
import {
  PlayIcon, SquareIcon, CheckCircle2Icon, XCircleIcon, LoaderCircleIcon, MinusCircleIcon, ChevronRightIcon,
} from "@@tools/icons";
import { debugCall, useDebugData, useDebugStream, fmtMs, fmtDateTime, Pill, Panel, Empty, fieldClass } from "./shared.tsx";
import { Console } from "./code.tsx";
import { __ } from "loopar";

const RUN_TONE = { running: "info", passed: "success", failed: "danger", cancelled: "muted", timeout: "warning", error: "danger" };

function StatusIcon(props: { status?: string | null; class?: string }) {
  const size = () => props.class ?? "h-4 w-4";
  return (
    <Switch fallback={<MinusCircleIcon class={cn(size(), "shrink-0 text-muted-foreground/50")} />}>
      <Match when={props.status === "running"}><LoaderCircleIcon class={cn(size(), "shrink-0 animate-spin text-sky-500")} /></Match>
      <Match when={props.status === "passed" || props.status === "pass"}><CheckCircle2Icon class={cn(size(), "shrink-0 text-emerald-500")} /></Match>
      <Match when={props.status === "failed" || props.status === "fail"}><XCircleIcon class={cn(size(), "shrink-0 text-red-500")} /></Match>
      <Match when={props.status === "cancelled"}><MinusCircleIcon class={cn(size(), "shrink-0 text-amber-500")} /></Match>
    </Switch>
  );
}

const testKey = (t?) => `${t.file}|${t.line}|${(t.path || []).join(">")}|${t.name}`;

/** Console lines of a failure: message, actual/expected, then the stack. */
function failureLines(error: Record<string, any> = {}) {
  const lines: any[] = String(error.message || "(no message)").split("\n");
  if (error.actual !== undefined || error.expected !== undefined) {
    lines.push("", ...String(error.actual).split("\n").map((l, i) => ({ text: l, prefix: i ? " " : "actual  ", className: "text-red-400" })));
    lines.push(...String(error.expected).split("\n").map((l, i) => ({ text: l, prefix: i ? " " : "expected", className: "text-emerald-400" })));
  }
  const frames = String(error.stack || "").split("\n").filter((l) => /^\s+at\s/.test(l));
  if (frames.length) lines.push("", ...frames);
  return lines;
}

/** One test inside an open file: a row; a failure opens to its console. */
function TestRow(props: { t: any; error?: any }) {
  const failed = () => props.t.status === "fail";
  const [open, setOpen] = createSignal(props.t.status === "fail", { ownedWrite: true });
  return (
    <li>
      <button
        type="button"
        disabled={!failed()}
        onClick={() => setOpen((o) => !o)}
        class={cn("flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs", failed() && "hover:bg-red-500/10")}
      >
        <StatusIcon status={props.t.status} class="h-3.5 w-3.5" />
        <span class={cn("flex-1 truncate", failed() && "font-medium text-red-600 dark:text-red-400")}>
          <Show when={props.t.path?.length}><span class="text-muted-foreground">{props.t.path.join(" › ")} › </span></Show>
          {props.t.name}
        </span>
        <span class="font-mono text-[11px] text-muted-foreground">{fmtMs(props.t.durationMs)}</span>
      </button>
      <Show when={failed() && open()}><Console class="mb-2 ml-7 mt-1" lines={failureLines(props.error)} /></Show>
    </li>
  );
}

/** A test file as an accordion row: summary when closed, its tests (and their failures) when open. */
function FileItem(props: { file: string; run: any; tests: any[]; errors: Map<string, any>; output: any[]; picked: boolean; onPick: () => void; open: boolean; onToggle: () => void; running: boolean; onRun: () => void; disabled: boolean; depth?: number }) {
  const depth = () => props.depth ?? 0;
  const f = () => props.run?.files?.find?.((x) => x.file === props.file);
  const isCurrent = () => props.running && props.run?.current?.file === props.file;
  const status = () => (isCurrent() ? "running" : f() ? (props.running ? (f().fail ? "failed" : "running") : f().status) : null);
  // The tree already says the owner and the segment: the file name is enough.
  const short = () => props.file.split("/").pop();

  return (
    <li class={cn("rounded-md", props.open && "bg-muted/30")}>
      <div class="flex items-center gap-2 py-1 pr-1" style={{ "padding-left": `${depth() * 1.25 + 0.25}rem` }}>
        <input type="checkbox" checked={props.picked} onChange={() => props.onPick()} onClick={(e) => e.stopPropagation()} />
        <button type="button" onClick={() => props.onToggle()} class="flex flex-1 items-center gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-accent">
          <ChevronRightIcon class={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", props.open && "rotate-90")} />
          <span class="flex-1 truncate font-mono" title={props.file}>{short()}</span>
          <Show when={f()}>
            <span class="flex items-center gap-1.5 font-mono text-[11px]">
              <span class="text-emerald-600 dark:text-emerald-400">{f().pass}✓</span>
              <Show when={f().fail > 0}><span class="text-red-600 dark:text-red-400">{f().fail}✗</span></Show>
              <Show when={f().skip > 0}><span class="text-muted-foreground">{f().skip}○</span></Show>
              <span class="w-14 text-right text-muted-foreground">{fmtMs(f().durationMs)}</span>
            </span>
          </Show>
          <StatusIcon status={status()} />
        </button>
        <RunButton disabled={props.disabled} onClick={props.onRun} title={__("Run this file")} />
      </div>
      <Show when={props.open}>
        <div class="pb-2 pr-2" style={{ "padding-left": `${depth() * 1.25 + 2}rem` }}>
          <Show
            when={props.tests.length || isCurrent()}
            fallback={<div class="px-2 py-1 text-xs text-muted-foreground">{f() || props.running ? "No results yet." : "Not run in this session — run it to see its tests."}</div>}
          >
            <ul>
              <For each={props.tests}>{(t: any) => <TestRow t={t} error={props.errors.get(testKey(t))} />}</For>
              <Show when={isCurrent() && props.run.current}>
                <li class="flex items-center gap-2 px-2 py-1 text-xs text-sky-600 dark:text-sky-400">
                  <LoaderCircleIcon class="h-3.5 w-3.5 shrink-0 animate-spin" />
                  <span class="flex-1 truncate">{props.run.current.name}</span>
                </li>
              </Show>
            </ul>
          </Show>
          <Show when={props.output.length > 0}>
            <div class="mt-1">
              <div class="mb-1 px-2 text-[11px] font-semibold text-muted-foreground">{__("output")}</div>
              <Console maxHeight="max-h-48" lines={props.output.map((o) => ({ text: o.text, className: o.stream === "stderr" ? "text-amber-300" : undefined }))} />
            </div>
          </Show>
        </div>
      </Show>
    </li>
  );
}

/** The ▶ at the right of every row: runs that file, segment or app. */
function RunButton(props: { disabled?: boolean; onClick?: () => void; title?: string }) {
  return (
    <button
      type="button"
      title={props.title}
      disabled={props.disabled}
      onClick={(e) => { e.stopPropagation(); props.onClick?.(); }}
      class="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
    >
      <PlayIcon class="h-3.5 w-3.5" />
    </button>
  );
}

/** A checkbox that shows "some picked" (indeterminate) as well as all / none. */
function TriCheckbox(props: { state: string; onChange: () => void }) {
  return (
    <input
      type="checkbox"
      checked={props.state === "all"}
      prop:indeterminate={props.state === "some"}
      onChange={() => props.onChange()}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

/** Status and counts of a group, from the files of the current run that belong to it. */
function groupSummary(files: string[], run, running) {
  const set = new Set(files);
  const ran = (run?.files || []).filter((f) => set.has(f.file));
  if (!ran.length) return { status: running && set.has(run?.current?.file) ? "running" : null, pass: 0, fail: 0 };
  const pass = ran.reduce((n, f) => n + (f.pass || 0), 0);
  const fail = ran.reduce((n, f) => n + (f.fail || 0), 0);
  const status = running && set.has(run?.current?.file) ? "running" : fail ? "failed" : "passed";
  return { status, pass, fail };
}

/** An app (or the framework) or one of its segments: a collapsible row with its check and its ▶. */
function GroupRow(props: { label: string; count: number; depth: number; open: boolean; onToggle: () => void; pick: string; onPick: () => void; summary: any; onRun: () => void; disabled: boolean; runTitle: string }) {
  return (
    <div class="flex items-center gap-2 py-1 pr-1" style={{ "padding-left": `${props.depth * 1.25 + 0.25}rem` }}>
      <TriCheckbox state={props.pick} onChange={props.onPick} />
      <button type="button" onClick={() => props.onToggle()} class="flex flex-1 items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-accent">
        <ChevronRightIcon class={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", props.open && "rotate-90")} />
        <span class={cn("flex-1 truncate", props.depth === 0 ? "text-xs font-semibold uppercase tracking-widest" : "text-xs font-medium")}>
          {props.label} <span class="font-normal normal-case tracking-normal text-muted-foreground">({props.count})</span>
        </span>
        <Show when={props.summary.status}>
          <span class="flex items-center gap-1.5 font-mono text-[11px]">
            <span class="text-emerald-600 dark:text-emerald-400">{props.summary.pass}✓</span>
            <Show when={props.summary.fail > 0}><span class="text-red-600 dark:text-red-400">{props.summary.fail}✗</span></Show>
          </span>
        </Show>
        <StatusIcon status={props.summary.status} />
      </button>
      <RunButton disabled={props.disabled} onClick={props.onRun} title={props.runTitle} />
    </div>
  );
}

const OWNER_LABEL = (owner: string) => (owner === "core" ? "Framework" : owner);

/** Run the repo's test suite in a child process and follow it live (realtime socket). */
export function TestsPanel() {
  const files = useDebugData("testFiles", {});
  const [picked, setPicked] = createSignal(new Set<string>(), { ownedWrite: true });
  const [openFiles, setOpenFiles] = createSignal(new Set<string>(), { ownedWrite: true });
  const [pattern, setPattern] = createSignal("", { ownedWrite: true });
  const [run, setRun] = createSignal<any>(null, { ownedWrite: true });
  const [tests, setTests] = createSignal<any[]>([], { ownedWrite: true });
  const [starting, setStarting] = createSignal(false, { ownedWrite: true });
  let lastPush = 0;
  let runId: string | null = null;
  let currentTests: any[] = [];
  const allowed = () => files.data?.allowed;
  const running = () => run()?.status === "running";

  const apply = (r: any, list: any[]) => {
    runId = r?.id ?? null;
    currentTests = list;
    setRun(() => r);
    setTests(list);
  };

  const loadRun = async (id?: string) => {
    try {
      const r = await debugCall("testRun", id ? { id } : {}, { notifyError: false });
      apply(r.run, r.run?.tests || []);
    } catch { /* no run yet */ }
  };

  onSettled(() => { loadRun(); });

  // Progress is pushed over the socket: the snapshot + the tests finished since the last push.
  useDebugStream("test", (msg: Record<string, any> = {}) => {
    if (!msg.run) return;
    lastPush = Date.now();
    const isNew = runId !== msg.run.id;
    apply(msg.run, isNew ? msg.tests || [] : [...currentTests, ...(msg.tests || [])]);
    if (msg.final) loadRun(msg.run.id); // the complete result (every test, full output)
  });

  // Safety net when the socket is down: re-read every 5 s while nothing arrives.
  createEffect(
    () => (running() ? run().id : null),
    (id) => {
      if (!id) return;
      const t = setInterval(() => { if (Date.now() - lastPush > 5000) loadRun(id); }, 5000);
      return () => clearInterval(t);
    },
  );

  // Everything starts collapsed; a finished run opens the way to the files that failed.
  createEffect(
    () => (run() && !running() ? run().id : null),
    (id) => {
      if (!id) return;
      const failed = (run().files || []).filter((f) => f.fail > 0).map((f) => f.file);
      if (!failed.length) return;
      const entry = new Map((files.data?.files || []).map((f) => [f.file, f]));
      const keys = failed.flatMap((file) => {
        const f: any = entry.get(file);
        const owner = !f?.app ? "core" : f.app;
        return [`g:${owner}`, `g:${owner}|${f?.suite}`, file];
      });
      setOpenFiles((s) => new Set([...s, ...keys]));
    },
  );

  const start = async (query: Record<string, any>) => {
    setStarting(true);
    try {
      const r = await debugCall("runTests", { ...query, ...(pattern() ? { namePattern: pattern() } : {}) });
      lastPush = Date.now();
      apply(r.run, r.run?.tests || []);
    } catch { /* toast already shown */ }
    setStarting(false);
  };

  // The tree: the framework first, then each app; inside, its segments (unit,
  // integration…) when it has more than one; then its files.
  const tree = createMemo(() => {
    const owners = new Map<string, Map<string, string[]>>();
    for (const f of files.data?.files || []) {
      const owner = !f.app ? "core" : f.app;
      if (!owners.has(owner)) owners.set(owner, new Map());
      const suites = owners.get(owner);
      if (!suites.has(f.suite)) suites.set(f.suite, []);
      suites.get(f.suite).push(f.file);
    }
    return [...owners.entries()]
      .sort(([a], [b]) => (a === "core" ? -1 : b === "core" ? 1 : a.localeCompare(b)))
      .map(([owner, suites]) => ({
        owner,
        files: [...suites.values()].flat(),
        suites: [...suites.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([suite, list]) => ({ suite, files: list })),
      }));
  });

  const pickState = (list: string[]) => {
    const n = list.filter((f) => picked().has(f)).length;
    return n === 0 ? "none" : n === list.length ? "all" : "some";
  };
  const pickAll = (list: string[]) => setPicked((s) => {
    const n = new Set(s);
    const all = list.every((f) => n.has(f));
    for (const f of list) all ? n.delete(f) : n.add(f);
    return n;
  });

  const testsByFile = createMemo(() => {
    const m = new Map<string, any[]>();
    for (const t of tests()) { if (!m.has(t.file)) m.set(t.file, []); m.get(t.file).push(t); }
    return m;
  });
  const errors = createMemo(() => new Map<string, any>((run()?.failures || []).map((f) => [testKey(f), f.error])));
  const outputByFile = createMemo(() => {
    const m = new Map<string, any[]>();
    for (const o of run()?.output || []) { if (!o.file) continue; if (!m.has(o.file)) m.set(o.file, []); m.get(o.file).push(o); }
    return m;
  });
  const runnerOutput = () => (run()?.output || []).filter((o) => !o.file);

  const toggleSet = (setter: (fn: (s: Set<string>) => Set<string>) => void, key: string) => setter((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const c = () => run()?.counts || {};
  const disabled = () => !allowed() || running() || starting();

  const fileRows = (list: string[], depth: number) => (
    <For each={list}>{(file) => (
      <FileItem
        file={file}
        run={run()}
        tests={testsByFile().get(file) || []}
        errors={errors()}
        output={outputByFile().get(file) || []}
        picked={picked().has(file)}
        onPick={() => toggleSet(setPicked, file)}
        open={openFiles().has(file)}
        onToggle={() => toggleSet(setOpenFiles, file)}
        running={running()}
        disabled={disabled()}
        onRun={() => start({ files: file })}
        depth={depth}
      />
    )}</For>
  );

  return (
    <div class="space-y-4">
      <Panel>
        <Show when={!allowed() && files.data}>
          <div class="mb-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs">{__("Test runs are only available while the core runs in development mode. From a terminal:")} <code>bun run test</code> {__("or the TUI (")}<code>bun run tui</code> {__("→ Tests).")}</div>
        </Show>
        <div class="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={disabled()} onClick={() => start({ suite: "all" })}><PlayIcon class="mr-1 h-3.5 w-3.5" />{__("All")}</Button>
          <Button size="sm" variant="outline" disabled={disabled()} onClick={() => start({ suite: "unit" })}>{__("Unit")}</Button>
          <Button size="sm" variant="outline" disabled={disabled()} onClick={() => start({ suite: "integration" })}>{__("Integration")}</Button>
          <Button size="sm" variant="outline" disabled={disabled() || !picked().size} onClick={() => start({ files: [...picked()].join(",") })}>{__("Selected (")}{picked().size})</Button>
          <Show when={running()}>
            <Button size="sm" variant="destructive" onClick={() => debugCall("cancelTests", { id: run().id }).then(() => loadRun(run().id))}><SquareIcon class="mr-1 h-3.5 w-3.5" />{__("Stop")}</Button>
          </Show>
          <input class={cn(fieldClass, "min-w-[14rem] flex-1")} placeholder={__("Only tests whose name matches (regex)…")} value={pattern()} onInput={(e) => setPattern(e.currentTarget.value)} />
        </div>
        <Show when={run()}>
          <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <StatusIcon status={run().status} />
            <Pill tone={RUN_TONE[run().status]}>{run().status}</Pill>
            <Pill tone="success">{c().pass} {__("passed")}</Pill>
            <Pill tone={c().fail ? "danger" : "muted"}>{c().fail} {__("failed")}</Pill>
            <Show when={c().skip > 0}><Pill>{c().skip} {__("skipped")}</Pill></Show>
            <Show when={c().cancelled > 0}><Pill tone="warning">{c().cancelled} {__("cancelled")}</Pill></Show>
            <Pill>{fmtMs(run().durationMs)}</Pill>
            <span class="truncate text-xs text-muted-foreground">
              {run().args?.files?.length ? `${run().args.files.length} file(s)` : `suite: ${run().args?.suite}`}
              {run().args?.namePattern ? ` · /${run().args.namePattern}/` : ""} · {fmtDateTime(run().startedAt)}
              {run().meta?.requestedBy ? ` · ${run().meta.requestedBy}` : ""}
            </span>
          </div>
        </Show>
      </Panel>

      <Panel
        title={__("Test files")}
        actions={(
          <>
            <button type="button" class="text-[11px] text-muted-foreground hover:text-foreground" onClick={() => setOpenFiles(new Set(tree().flatMap((o) => [`g:${o.owner}`, ...o.suites.map((x) => `g:${o.owner}|${x.suite}`)])))}>{__("expand all")}</button>
            <button type="button" class="text-[11px] text-muted-foreground hover:text-foreground" onClick={() => setOpenFiles(new Set<string>())}>{__("collapse all")}</button>
          </>
        )}
      >
        <Show when={tree().length} fallback={<Empty>{__("No test files under test/ or apps/<app>/test/.")}</Empty>}>
          <ul class="space-y-0.5">
            <For each={tree()}>{(o) => {
              const ownerKey = `g:${o.owner}`;
              const ownerOpen = () => openFiles().has(ownerKey);
              return (
                <li>
                  <GroupRow
                    label={OWNER_LABEL(o.owner)}
                    count={o.files.length}
                    depth={0}
                    open={ownerOpen()}
                    onToggle={() => toggleSet(setOpenFiles, ownerKey)}
                    pick={pickState(o.files)}
                    onPick={() => pickAll(o.files)}
                    summary={groupSummary(o.files, run(), running())}
                    disabled={disabled()}
                    onRun={() => start({ app: o.owner, suite: "all" })}
                    runTitle={__("Run every test of {0}", [OWNER_LABEL(o.owner)])}
                  />
                  <Show when={ownerOpen()}>
                    <ul class="space-y-0.5">
                      <Show when={o.suites.length > 1} fallback={fileRows(o.files, 1)}>
                        <For each={o.suites}>{(x) => {
                          const key = `g:${o.owner}|${x.suite}`;
                          const open = () => openFiles().has(key);
                          return (
                            <li>
                              <GroupRow
                                label={x.suite}
                                count={x.files.length}
                                depth={1}
                                open={open()}
                                onToggle={() => toggleSet(setOpenFiles, key)}
                                pick={pickState(x.files)}
                                onPick={() => pickAll(x.files)}
                                summary={groupSummary(x.files, run(), running())}
                                disabled={disabled()}
                                onRun={() => start({ app: o.owner, suite: x.suite })}
                                runTitle={__("Run the {0} tests of {1}", [x.suite, OWNER_LABEL(o.owner)])}
                              />
                              <Show when={open()}><ul class="space-y-0.5">{fileRows(x.files, 2)}</ul></Show>
                            </li>
                          );
                        }}</For>
                      </Show>
                    </ul>
                  </Show>
                </li>
              );
            }}</For>
          </ul>
        </Show>
      </Panel>

      <Show when={runnerOutput().length > 0}>
        <Panel title={__("Runner output")}>
          <Console lines={runnerOutput().map((o) => o.text)} />
        </Panel>
      </Show>
    </div>
  );
}
