'use strict';

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@cn/lib/utils";
import { Button } from "@cn/components/ui/button";
import {
  PlayIcon, SquareIcon, CheckCircle2Icon, XCircleIcon, LoaderCircleIcon, MinusCircleIcon, ChevronRightIcon,
} from "@@tools/icons";
import { debugCall, useDebugData, useDebugStream, fmtMs, fmtDateTime, Pill, Panel, Empty, fieldClass } from "./shared.tsx";
import { Console } from "./code.tsx";
import { __ } from "loopar";

const RUN_TONE = { running: "info", passed: "success", failed: "danger", cancelled: "muted", timeout: "warning", error: "danger" };

function StatusIcon({ status, className = "h-4 w-4" }: Record<string, any>) {
  if (status === "running") return <LoaderCircleIcon className={cn(className, "shrink-0 animate-spin text-sky-500")} />;
  if (status === "passed" || status === "pass") return <CheckCircle2Icon className={cn(className, "shrink-0 text-emerald-500")} />;
  if (status === "failed" || status === "fail") return <XCircleIcon className={cn(className, "shrink-0 text-red-500")} />;
  if (status === "cancelled") return <MinusCircleIcon className={cn(className, "shrink-0 text-amber-500")} />;
  return <MinusCircleIcon className={cn(className, "shrink-0 text-muted-foreground/50")} />;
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
function TestRow({ t, error }: Record<string, any>) {
  const failed = t.status === "fail";
  const [open, setOpen] = useState(failed);
  return (
    <li>
      <button
        type="button"
        disabled={!failed}
        onClick={() => setOpen((o) => !o)}
        className={cn("flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs", failed && "hover:bg-red-500/10")}
      >
        <StatusIcon status={t.status} className="h-3.5 w-3.5" />
        <span className={cn("flex-1 truncate", failed && "font-medium text-red-600 dark:text-red-400")}>
          {t.path?.length ? <span className="text-muted-foreground">{t.path.join(" › ")} › </span> : null}
          {t.name}
        </span>
        <span className="font-mono text-[11px] text-muted-foreground">{fmtMs(t.durationMs)}</span>
      </button>
      {failed && open && <Console className="mb-2 ml-7 mt-1" lines={failureLines(error)} />}
    </li>
  );
}

/** A test file as an accordion row: summary when closed, its tests (and their failures) when open. */
function FileItem({ file, run, tests, errors, output, picked, onPick, open, onToggle, running, onRun, disabled, depth = 0 }: Record<string, any>) {
  const f = run?.files?.find?.((x) => x.file === file);
  const isCurrent = running && run?.current?.file === file;
  const status = isCurrent ? "running" : f ? (running ? (f.fail ? "failed" : "running") : f.status) : null;
  // The tree already says the owner and the segment: the file name is enough.
  const short = file.split("/").pop();

  return (
    <li className={cn("rounded-md", open && "bg-muted/30")}>
      <div className="flex items-center gap-2 py-1 pl-1 pr-1" style={{ paddingLeft: `${depth * 1.25 + 0.25}rem` }}>
        <input type="checkbox" checked={picked} onChange={onPick} onClick={(e) => e.stopPropagation()} />
        <button type="button" onClick={onToggle} className="flex flex-1 items-center gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-accent">
          <ChevronRightIcon className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
          <span className="flex-1 truncate font-mono" title={file}>{short}</span>
          {f && (
            <span className="flex items-center gap-1.5 font-mono text-[11px]">
              <span className="text-emerald-600 dark:text-emerald-400">{f.pass}✓</span>
              {f.fail > 0 && <span className="text-red-600 dark:text-red-400">{f.fail}✗</span>}
              {f.skip > 0 && <span className="text-muted-foreground">{f.skip}○</span>}
              <span className="w-14 text-right text-muted-foreground">{fmtMs(f.durationMs)}</span>
            </span>
          )}
          <StatusIcon status={status} />
        </button>
        <RunButton disabled={disabled} onClick={onRun} title={__("Run this file")} />
      </div>
      {open && (
        <div className="pb-2 pr-2" style={{ paddingLeft: `${depth * 1.25 + 2}rem` }}>
          {!tests.length && !isCurrent ? (
            <div className="px-2 py-1 text-xs text-muted-foreground">{f || running ? "No results yet." : "Not run in this session — run it to see its tests."}</div>
          ) : (
            <ul>
              {tests.map((t, i) => <TestRow key={i} t={t} error={errors.get(testKey(t))} />)}
              {isCurrent && run.current && (
                <li className="flex items-center gap-2 px-2 py-1 text-xs text-sky-600 dark:text-sky-400">
                  <LoaderCircleIcon className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  <span className="flex-1 truncate">{run.current.name}</span>
                </li>
              )}
            </ul>
          )}
          {output.length > 0 && (
            <div className="mt-1">
              <div className="mb-1 px-2 text-[11px] font-semibold text-muted-foreground">{__("output")}</div>
              <Console maxHeight="max-h-48" lines={output.map((o) => ({ text: o.text, className: o.stream === "stderr" ? "text-amber-300" : undefined }))} />
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** The ▶ at the right of every row: runs that file, segment or app. */
function RunButton({ disabled, onClick, title }: Record<string, any>) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onClick?.(); }}
      className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
    >
      <PlayIcon className="h-3.5 w-3.5" />
    </button>
  );
}

/** A checkbox that shows "some picked" (indeterminate) as well as all / none. */
function TriCheckbox({ state, onChange }: Record<string, any>) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === "some"; }, [state]);
  return <input ref={ref} type="checkbox" checked={state === "all"} onChange={onChange} onClick={(e) => e.stopPropagation()} />;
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
function GroupRow({ label, count, depth, open, onToggle, pick, onPick, summary, onRun, disabled, runTitle }: Record<string, any>) {
  return (
    <div className="flex items-center gap-2 py-1 pr-1" style={{ paddingLeft: `${depth * 1.25 + 0.25}rem` }}>
      <TriCheckbox state={pick} onChange={onPick} />
      <button type="button" onClick={onToggle} className="flex flex-1 items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-accent">
        <ChevronRightIcon className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
        <span className={cn("flex-1 truncate", depth === 0 ? "text-xs font-semibold uppercase tracking-widest" : "text-xs font-medium")}>
          {label} <span className="font-normal normal-case tracking-normal text-muted-foreground">({count})</span>
        </span>
        {summary.status && (
          <span className="flex items-center gap-1.5 font-mono text-[11px]">
            <span className="text-emerald-600 dark:text-emerald-400">{summary.pass}✓</span>
            {summary.fail > 0 && <span className="text-red-600 dark:text-red-400">{summary.fail}✗</span>}
          </span>
        )}
        <StatusIcon status={summary.status} />
      </button>
      <RunButton disabled={disabled} onClick={onRun} title={runTitle} />
    </div>
  );
}

const OWNER_LABEL = (owner: string) => (owner === "core" ? "Framework" : owner);

/** Run the repo's node:test suite in a child process and follow it live (realtime socket). */
export function TestsPanel() {
  const files = useDebugData("testFiles", {});
  const [picked, setPicked] = useState(new Set<any>());
  const [openFiles, setOpenFiles] = useState(new Set<any>());
  const [pattern, setPattern] = useState("");
  const [run, setRun] = useState(null);
  const [tests, setTests] = useState([]);
  const [starting, setStarting] = useState(false);
  const lastPush = useRef(0);
  const runId = useRef(null);
  const allowed = files.data?.allowed;
  const running = run?.status === "running";

  useEffect(() => { runId.current = run?.id ?? null; }, [run?.id]);

  const loadRun = useCallback(async (id?) => {
    try {
      const r = await debugCall("testRun", id ? { id } : {}, { notifyError: false });
      setRun(r.run);
      setTests(r.run?.tests || []);
    } catch { /* no run yet */ }
  }, []);

  useEffect(() => { loadRun(); }, [loadRun]);

  // Progress is pushed over the socket: the snapshot + the tests finished since the last push.
  useDebugStream("test", (msg: Record<string, any> = {}) => {
    if (!msg.run) return;
    lastPush.current = Date.now();
    const isNew = runId.current !== msg.run.id;
    runId.current = msg.run.id;
    setRun(msg.run);
    setTests((t) => (isNew ? msg.tests || [] : [...t, ...(msg.tests || [])]));
    if (msg.final) loadRun(msg.run.id); // the complete result (every test, full output)
  });

  // Safety net when the socket is down: re-read every 5 s while nothing arrives.
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => { if (Date.now() - lastPush.current > 5000) loadRun(run.id); }, 5000);
    return () => clearInterval(t);
  }, [running, run?.id, loadRun]);

  // Everything starts collapsed; a finished run opens the way to the files that failed.
  useEffect(() => {
    if (!run || running) return;
    const failed = (run.files || []).filter((f) => f.fail > 0).map((f) => f.file);
    if (!failed.length) return;
    const entry = new Map((files.data?.files || []).map((f) => [f.file, f]));
    const keys = failed.flatMap((file) => {
      const f: any = entry.get(file);
      const owner = !f?.app ? "core" : f.app;
      return [`g:${owner}`, `g:${owner}|${f?.suite}`, file];
    });
    setOpenFiles((s) => new Set([...s, ...keys]));
  }, [run?.id, running]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async (query?) => {
    setStarting(true);
    try {
      const r = await debugCall("runTests", { ...query, ...(pattern ? { namePattern: pattern } : {}) });
      lastPush.current = Date.now();
      setRun(r.run);
      setTests(r.run?.tests || []);
    } catch { /* toast already shown */ }
    setStarting(false);
  };

  // The tree: the framework first, then each app; inside, its segments (unit,
  // integration…) when it has more than one; then its files.
  const tree = useMemo(() => {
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
  }, [files.data]);

  const pickState = (list: string[]) => {
    const n = list.filter((f) => picked.has(f)).length;
    return n === 0 ? "none" : n === list.length ? "all" : "some";
  };
  const pickAll = (list: string[]) => setPicked((s) => {
    const n = new Set(s);
    const all = list.every((f) => n.has(f));
    for (const f of list) all ? n.delete(f) : n.add(f);
    return n;
  });

  const testsByFile = useMemo(() => {
    const m = new Map<any, any>();
    for (const t of tests) { if (!m.has(t.file)) m.set(t.file, []); m.get(t.file).push(t); }
    return m;
  }, [tests]);
  const errors = useMemo(() => new Map((run?.failures || []).map((f) => [testKey(f), f.error])), [run?.failures]);
  const outputByFile = useMemo(() => {
    const m = new Map<any, any>();
    for (const o of run?.output || []) { if (!o.file) continue; if (!m.has(o.file)) m.set(o.file, []); m.get(o.file).push(o); }
    return m;
  }, [run?.output]);
  const runnerOutput = (run?.output || []).filter((o) => !o.file);

  const toggleSet = (setter?, key?) => setter((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const c = run?.counts;
  const disabled = !allowed || running || starting;

  return (
    <div className="space-y-4">
      <Panel>
        {!allowed && files.data && (
          <div className="mb-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs">{__("Test runs are only available while the core runs in development mode. From a terminal:")} <code>bun run test</code> {__("or the TUI (")}<code>bun run tui</code> {__("→ Tests).")}</div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={disabled} onClick={() => start({ suite: "all" })}><PlayIcon className="mr-1 h-3.5 w-3.5" />{__("All")}</Button>
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => start({ suite: "unit" })}>{__("Unit")}</Button>
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => start({ suite: "integration" })}>{__("Integration")}</Button>
          <Button size="sm" variant="outline" disabled={disabled || !picked.size} onClick={() => start({ files: [...picked].join(",") })}>{__("Selected (")}{picked.size})</Button>
          {running && <Button size="sm" variant="destructive" onClick={() => debugCall("cancelTests", { id: run.id }).then(() => loadRun(run.id))}><SquareIcon className="mr-1 h-3.5 w-3.5" />{__("Stop")}</Button>}
          <input className={cn(fieldClass, "min-w-[14rem] flex-1")} placeholder={__("Only tests whose name matches (regex)…")} value={pattern} onChange={(e) => setPattern(e.target.value)} />
        </div>
        {run && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <StatusIcon status={run.status} />
            <Pill tone={RUN_TONE[run.status]}>{run.status}</Pill>
            <Pill tone="success">{c.pass} {__("passed")}</Pill>
            <Pill tone={c.fail ? "danger" : "muted"}>{c.fail} {__("failed")}</Pill>
            {c.skip > 0 && <Pill>{c.skip} {__("skipped")}</Pill>}
            {c.cancelled > 0 && <Pill tone="warning">{c.cancelled} {__("cancelled")}</Pill>}
            <Pill>{fmtMs(run.durationMs)}</Pill>
            <span className="truncate text-xs text-muted-foreground">
              {run.args?.files?.length ? `${run.args.files.length} file(s)` : `suite: ${run.args?.suite}`}
              {run.args?.namePattern ? ` · /${run.args.namePattern}/` : ""} · {fmtDateTime(run.startedAt)}
              {run.meta?.requestedBy ? ` · ${run.meta.requestedBy}` : ""}
            </span>
          </div>
        )}
      </Panel>

      <Panel
        title={__("Test files")}
        actions={(
          <>
            <button type="button" className="text-[11px] text-muted-foreground hover:text-foreground" onClick={() => setOpenFiles(new Set(tree.flatMap((o) => [`g:${o.owner}`, ...o.suites.map((x) => `g:${o.owner}|${x.suite}`)])))}>{__("expand all")}</button>
            <button type="button" className="text-[11px] text-muted-foreground hover:text-foreground" onClick={() => setOpenFiles(new Set<any>())}>{__("collapse all")}</button>
          </>
        )}
      >
        {!tree.length ? <Empty>{__("No test files under test/ or apps/<app>/test/.")}</Empty> : (
          <ul className="space-y-0.5">
            {tree.map((o) => {
              const ownerKey = `g:${o.owner}`;
              const ownerOpen = openFiles.has(ownerKey);
              const segmented = o.suites.length > 1;
              const fileRows = (list: string[], depth: number) => list.map((file) => (
                <FileItem
                  key={file}
                  file={file}
                  run={run}
                  tests={testsByFile.get(file) || []}
                  errors={errors}
                  output={outputByFile.get(file) || []}
                  picked={picked.has(file)}
                  onPick={() => toggleSet(setPicked, file)}
                  open={openFiles.has(file)}
                  onToggle={() => toggleSet(setOpenFiles, file)}
                  running={running}
                  disabled={disabled}
                  onRun={() => start({ files: file })}
                  depth={depth}
                />
              ));
              return (
                <li key={o.owner}>
                  <GroupRow
                    label={OWNER_LABEL(o.owner)}
                    count={o.files.length}
                    depth={0}
                    open={ownerOpen}
                    onToggle={() => toggleSet(setOpenFiles, ownerKey)}
                    pick={pickState(o.files)}
                    onPick={() => pickAll(o.files)}
                    summary={groupSummary(o.files, run, running)}
                    disabled={disabled}
                    onRun={() => start({ app: o.owner, suite: "all" })}
                    runTitle={__("Run every test of {0}", [OWNER_LABEL(o.owner)])}
                  />
                  {ownerOpen && (
                    <ul className="space-y-0.5">
                      {!segmented ? fileRows(o.files, 1) : o.suites.map((x) => {
                        const key = `g:${o.owner}|${x.suite}`;
                        const open = openFiles.has(key);
                        return (
                          <li key={key}>
                            <GroupRow
                              label={x.suite}
                              count={x.files.length}
                              depth={1}
                              open={open}
                              onToggle={() => toggleSet(setOpenFiles, key)}
                              pick={pickState(x.files)}
                              onPick={() => pickAll(x.files)}
                              summary={groupSummary(x.files, run, running)}
                              disabled={disabled}
                              onRun={() => start({ app: o.owner, suite: x.suite })}
                              runTitle={__("Run the {0} tests of {1}", [x.suite, OWNER_LABEL(o.owner)])}
                            />
                            {open && <ul className="space-y-0.5">{fileRows(x.files, 2)}</ul>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {runnerOutput.length > 0 && (
        <Panel title={__("Runner output")}>
          <Console lines={runnerOutput.map((o) => o.text)} />
        </Panel>
      )}
    </div>
  );
}
