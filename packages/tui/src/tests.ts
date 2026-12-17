/**
 * Tests tab — run the repo's node:test suite from the TUI and follow it live.
 *
 * Same runner as the Debugger page and /api/Debugger/runTests
 * (packages/loopar/core/debug/test-runner.ts): a child `node --test` with an
 * NDJSON reporter, parsed into counts, per-file status and failures with
 * their assertion diff. The run keeps going if you switch tabs; leaving the
 * TUI stops it.
 *
 * The files are a tree, like the Debugger's: the framework, then each app;
 * inside, its segments (unit, integration…) when it has more than one; then
 * its files. Everything starts collapsed; a run with failures opens the way
 * to them. Every row has its check on the left and its ▶ on the right.
 *
 * Keys (tests view):
 *   ↑↓ move · space check (a group checks all its files)
 *   Enter open/close a group, run a file · r run the row (▶) · p run the checked
 *   a all · c framework only · o the cursor's app · u unit · i integration
 *   f re-run failed files · x stop
 *   PgUp/PgDn scroll results · Tab/Esc back to tenants
 */
import { runTests, listTestFiles } from "loopar/core/debug/test-runner";
import { watchProcess, CORE_PROCESS_NAME } from "loopar/bin/process-manager";
import { state } from "./state.ts";
import { render } from "./render.ts";
import { notice, errText } from "./notice.ts";
import { askCore } from "./core-ipc.ts";

// The core's test runs (core/debug/test-ipc.ts): with the core online (and in
// development), a run is the core's — the desk's Debugger shows the same run,
// and a run started there shows here. Otherwise the TUI runs the tests itself.
const TESTS_TOPIC = "loopar:tests";
const askTests = (op, data = {}) => askCore(op, data, { topic: TESTS_TOPIC, timeoutMs: 5000 });

let renderQueued = false;
let exitHook = false;

function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  setTimeout(() => {
    renderQueued = false;
    if (state.view === "tests") render();
  }, 100);
}

function T() {
  state.tests ??= {
    files: [],
    cursor: 0,
    scroll: 0,
    picked: new Set(),
    open: new Set(), // keys of the open groups: "g:<owner>", "g:<owner>|<suite>"
    handle: null, // runTests() handle of the current/last run
    detailScroll: 0,
    listH: 10, // set by render
  };
  return state.tests;
}

const ownerLabel = (owner) => (owner === "core" ? "Framework" : owner);

/**
 * The visible rows of the tree: groups (an app or the framework, and its
 * segments when it has more than one) and the files of the open ones.
 */
export function treeRows() {
  const t = T();
  const owners = new Map();
  for (const f of t.files) {
    const owner = f.app || "core";
    if (!owners.has(owner)) owners.set(owner, new Map());
    const suites = owners.get(owner);
    if (!suites.has(f.suite)) suites.set(f.suite, []);
    suites.get(f.suite).push(f.file);
  }
  const rows = [];
  const order = [...owners.keys()].sort((a, b) => (a === "core" ? -1 : b === "core" ? 1 : a.localeCompare(b)));
  for (const owner of order) {
    const suites = [...owners.get(owner).entries()].sort(([a], [b]) => a.localeCompare(b));
    const files = suites.flatMap(([, list]) => list);
    const key = `g:${owner}`;
    rows.push({ kind: "group", key, owner, label: ownerLabel(owner), files, depth: 0 });
    if (!t.open.has(key)) continue;
    if (suites.length === 1) {
      for (const file of files) rows.push({ kind: "file", file, owner, depth: 1 });
      continue;
    }
    for (const [suite, list] of suites) {
      const skey = `g:${owner}|${suite}`;
      rows.push({ kind: "group", key: skey, owner, suite, label: suite, files: list, depth: 1 });
      if (t.open.has(skey)) for (const file of list) rows.push({ kind: "file", file, owner, depth: 2 });
    }
  }
  return rows;
}

const currentRow = () => treeRows()[T().cursor];

/**
 * A run of the core as the views read it (the shape of a local TestRun):
 * `files` keyed by file, the rest as the core sends it.
 */
function remoteRun(snap) {
  const files = Array.isArray(snap.files) ? Object.fromEntries(snap.files.map((f) => [f.file, f])) : (snap.files || {});
  return { ...snap, files, failures: snap.failures || [], output: snap.output || [], counts: snap.counts || {} };
}

function remoteHandle(snap) {
  return {
    remote: true,
    id: snap.id,
    run: remoteRun(snap),
    cancel() {
      askTests("cancel").catch((err) => { notice(errText(err), "error", "Tests"); render(); });
      return true;
    },
  };
}

/** A run finished (local or the core's): open the way to its failures, say how it went. */
function finished(result) {
  const t = T();
  const failed = new Set(Object.values(result.files || {}).filter((f: any) => f.fail > 0).map((f: any) => f.file));
  for (const f of t.files) if (failed.has(f.file)) { t.open.add(`g:${f.app || "core"}`); t.open.add(`g:${f.app || "core"}|${f.suite}`); }
  const c = result.counts || {};
  state.message = `${result.status} · ${c.pass} passed · ${c.fail} failed${c.skip ? ` · ${c.skip} skipped` : ""} · ${((result.durationMs || 0) / 1000).toFixed(1)}s`;
  state.messageKind = result.status === "passed" ? "ok" : "error";
  render();
}

/** Progress of any of the core's runs, wherever it was started. */
function onPush({ run, final }) {
  const t = T();
  if (!run) return;
  // A local run in progress is its own: the core's don't replace it.
  if (t.handle && !t.handle.remote && t.handle.run?.status === "running") return;
  if (!t.handle?.remote || t.handle.id !== run.id) {
    t.handle = remoteHandle(run);
    t.detailScroll = 0;
    if (!final) {
      const who = run.meta?.requestedBy && run.meta.requestedBy !== "terminal" ? ` (${run.meta.requestedBy})` : "";
      state.message = `following the server's run${who}…`;
      state.messageKind = "info";
    }
  } else {
    t.handle.run = remoteRun(run);
  }
  if (final) finished(t.handle.run);
  else scheduleRender();
}

let link = null;
let linking = null;

/** Follow the core's runs (once; again after the core or supervisor comes back). */
function ensureLink() {
  if (link || linking) return linking;
  linking = watchProcess(CORE_PROCESS_NAME, (msg) => {
    if (msg?.data?.topic === `${TESTS_TOPIC}:push`) onPush(msg.data.push || {});
  }, { onClosed: () => { link = null; } })
    .then((l) => { link = l; return l; })
    .catch(() => null)
    .finally(() => { linking = null; });
  return linking;
}

/** On opening the tab: catch up with the core's active (or latest) run. */
async function syncWithCore() {
  await ensureLink();
  try {
    const { run } = await askTests("state");
    const t = T();
    if (!run || (t.handle && !t.handle.remote && t.handle.run?.status === "running")) return;
    if (t.handle?.remote && t.handle.id === run.id) { t.handle.run = remoteRun(run); return render(); }
    if (run.status === "running" || !t.handle) { t.handle = remoteHandle(run); render(); }
  } catch { /* core down or older: local runs */ }
}

export function openTests() {
  const t = T();
  syncWithCore();
  t.files = listTestFiles(process.cwd());
  t.cursor = Math.min(t.cursor, Math.max(0, treeRows().length - 1));
  state.view = "tests";
  if (!t.handle) {
    state.message = t.files.length
      ? "space check · ⏎ open/run · r run row · p run checked · a all · c framework · f failed"
      : "no test files under test/ or apps/<app>/test/";
    state.messageKind = "info";
  }
  render();
}

export function closeTests() {
  state.view = "tenants";
}

export const testsRunning = () => state.tests?.handle?.run?.status === "running";

async function start(opts, label) {
  const t = T();
  if (testsRunning()) {
    notice("A run is already in progress. Stop it first (x).", "info", "Tests");
    return render();
  }
  // The core's run when it can take it: the desk sees it too.
  try {
    await ensureLink();
    const { run } = await askTests("start", { opts });
    t.handle = remoteHandle(run);
    t.detailScroll = 0;
    state.message = `running ${label} on the server…`;
    state.messageKind = "info";
    return render();
  } catch (err) {
    // 409: a run is already going (started in the desk, maybe): follow it.
    if (err?.status === 409) {
      notice(errText(err), "info", "Tests");
      await syncWithCore();
      return render();
    }
    // Core down, older, or not in development (403): run here.
  }
  runLocally(opts, label);
}

function runLocally(opts, label) {
  const t = T();
  let handle;
  try {
    handle = runTests({ root: process.cwd(), ...opts, onEvent: scheduleRender });
  } catch (err) {
    notice(errText(err), "error", "Tests");
    return render();
  }
  t.handle = handle;
  t.detailScroll = 0;
  state.message = `running ${label}…`;
  state.messageKind = "info";

  if (!exitHook) {
    exitHook = true;
    // A local run dies with the TUI; the core's goes on (the desk may follow it).
    process.on("exit", () => { try { if (!state.tests?.handle?.remote) state.tests?.handle?.cancel(); } catch { /* already gone */ } });
  }

  handle.promise.then((result) => {
    if (t.handle !== handle) return;
    finished(result);
  });
  render();
}

export const runAll = () => start({ suite: "all" }, "all tests");
export const runUnit = () => start({ suite: "unit" }, "unit tests");
export const runIntegration = () => start({ suite: "integration" }, "integration tests");
/** The framework's own tests (test/), without any app's. */
export const runCore = () => start({ app: "core" }, "framework tests");
/** Every test of the app (or the framework) of the row under the cursor. */
export function runOwner() {
  const r = currentRow();
  if (!r) return;
  start({ app: r.owner }, `${ownerLabel(r.owner)} tests`);
}

/** The ▶ of a row: that file, that segment or that app. */
export function runRow(index = T().cursor) {
  const r = treeRows()[index];
  if (!r) return;
  if (r.kind === "file") return start({ files: [r.file] }, r.file);
  if (r.suite) return start({ app: r.owner, suite: r.suite }, `${ownerLabel(r.owner)} · ${r.suite}`);
  return start({ app: r.owner }, `${ownerLabel(r.owner)} tests`);
}

/** The checked files; with none checked, the row under the cursor. */
export function runSelection() {
  const t = T();
  if (!t.picked.size) return runRow();
  const files = [...t.picked];
  start({ files }, files.length === 1 ? files[0] : `${files.length} files`);
}

/** Enter: a group opens or closes; a file runs. */
export function activateRow(index = T().cursor) {
  const r = treeRows()[index];
  if (!r) return;
  if (r.kind === "file") return runRow(index);
  toggleOpen(index);
}

export function toggleOpen(index = T().cursor) {
  const t = T();
  const r = treeRows()[index];
  if (!r || r.kind !== "group") return;
  t.open.has(r.key) ? t.open.delete(r.key) : t.open.add(r.key);
  t.cursor = Math.min(index, Math.max(0, treeRows().length - 1));
  render();
}

export function runFailed() {
  const t = T();
  const failed = (t.handle?.run ? Object.values(t.handle.run.files as Record<string, any>) : [])
    .filter((f) => f.fail > 0 && f.file !== "(runner)")
    .map((f) => f.file);
  if (!failed.length) {
    notice("The last run has no failed files.", "info", "Tests");
    return render();
  }
  start({ files: failed }, `${failed.length} failed file${failed.length > 1 ? "s" : ""}`);
}

export function stopRun() {
  const h = state.tests?.handle;
  if (h?.cancel()) {
    state.message = "stopping…";
    state.messageKind = "info";
  }
  render();
}

export function moveCursor(delta) {
  const t = T();
  t.cursor = Math.min(Math.max(0, t.cursor + delta), Math.max(0, treeRows().length - 1));
  render();
}

/** Check the row: a file, or every file of a group (all checked → none). */
export function togglePick(index = T().cursor) {
  const t = T();
  const r = treeRows()[index];
  if (!r) return;
  const files = r.kind === "file" ? [r.file] : r.files;
  const all = files.every((f) => t.picked.has(f));
  for (const f of files) all ? t.picked.delete(f) : t.picked.add(f);
  render();
}

export function scrollDetail(delta) {
  const t = T();
  if (delta < 0) t.follow = false; // reading back pauses following; render resumes it at the bottom
  t.detailScroll = Math.max(0, t.detailScroll + delta);
  render();
}
