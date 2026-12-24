/**
 * CODE section — work on the project's code without leaving the TUI:
 *
 *   build    bun run build: a new release, made live (rollback: actions.ts)
 *   install  bun install: the dependencies
 *   check    bun run check: types, lint and layers
 *   console  a CLI command (bun bin/cli/index.js …) or `bun …`, for what the
 *            sections don't cover (backup, certs, integrity, user…)
 *
 * Each runs under the supervisor as a one-shot process (bin/task.ts): it
 * goes on when the TUI closes, and its output is that process's log file,
 * streamed live (health.ts relays the lines here).
 */
import path from "path";
import { execFile } from "child_process";
import { BUILD_PROCESS_NAME, startTaskProcess, stopProcess } from "loopar/bin/process-manager";
import { logPaths } from "loopar/bin/supervisor/protocol";
import { readBuildLock } from "loopar/bin/build-lock";
import { type BuildStatus } from "loopar/bin/build-inputs";
import { readTail, STAMP_RE } from "loopar/core/logging/tenant-log";
import { coreEnv } from "loopar/core/config/core-config";
import { state, NO_SUPERVISOR } from "./state.ts";
import { stripAnsi } from "./term.ts";
import { render } from "./render.ts";
import { notice, errText } from "./notice.ts";
import { serverState, ensureSupervisor, sampleNow } from "./health.ts";

const ROOT = process.cwd();
const MAX_LINES = 2000;
const GIT_EVERY_MS = 10_000;

export type TaskKey = "build" | "install" | "check" | "cmd";
export const TASK_KEYS: TaskKey[] = ["build", "install", "check", "cmd"];
export const TASKS: Record<TaskKey, { name: string; label: string; glyph: string }> = {
  build: { name: BUILD_PROCESS_NAME, label: "Build", glyph: "⚒" },
  install: { name: "loopar-install", label: "Install", glyph: "⬇" },
  check: { name: "loopar-check", label: "Check", glyph: "✓" },
  cmd: { name: "loopar-cmd", label: "Console", glyph: "›" },
};
const KEY_OF: Record<string, TaskKey> = Object.fromEntries(TASK_KEYS.map((k) => [TASKS[k].name, k]));

export interface OutLine { text: string; at: number | null }

export interface CodeState {
  pane: TaskKey;
  lines: Record<TaskKey, OutLine[]>;
  /** Lines up from the bottom (0 = following). */
  scroll: Record<TaskKey, number>;
  /** Running at the last sample. */
  running: Record<TaskKey, boolean>;
  loaded: Record<TaskKey, boolean>;
  /** Console input, its history (newest last) and the history entry shown. */
  input: string;
  history: string[];
  histIdx: number | null;
  /** The CLI's own help (bin/cli/index.js help): what the console can run. */
  help: string[] | null;
  git: { branch: string; changed: number; last: string } | null;
}

const byKey = <T>(f: () => T) => Object.fromEntries(TASK_KEYS.map((k) => [k, f()])) as Record<TaskKey, T>;

function P(): CodeState {
  state.code ??= {
    pane: "build",
    lines: byKey(() => []), scroll: byKey(() => 0), running: byKey(() => false), loaded: byKey(() => false),
    input: "", history: [], histIdx: null, help: null, git: null,
  };
  return state.code;
}

export const codeState = () => state.code as CodeState | null;

// ─── task state ──────────────────────────────────────────────────────────────

export const taskProc = (k: TaskKey) => serverState()?.stats?.processes.find((p) => p.name === TASKS[k].name) || null;
const isRunning = (p) => !!p && (p.status === "online" || p.status === "launching");
export const taskRunning = (k: TaskKey) => isRunning(taskProc(k));

/** A build runs: ours (supervised) or another holding the build lock (App Manager, a console). */
export function buildRunning() {
  return taskRunning("build") || !!serverState()?.build?.lock;
}

/** The task running now, if any (for the rail). */
export const runningTask = (): TaskKey | null => TASK_KEYS.find((k) => taskRunning(k)) || null;

// ─── output ──────────────────────────────────────────────────────────────────

let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  setTimeout(() => { renderQueued = false; if (state.view === "code") render(); }, 120);
}

function push(k: TaskKey, line: OutLine) {
  const L = P().lines[k];
  L.push(line);
  if (L.length > MAX_LINES) L.splice(0, L.length - MAX_LINES);
}

/** A line of a supervised process (health.ts relays every one): ours when it is a task. */
export function taskLog(name: string, line: string, at: number) {
  const k = KEY_OF[name];
  if (!k) return;
  if (/^\[supervisor\] started/.test(line)) { P().lines[k] = []; P().scroll[k] = 0; }
  push(k, { text: line, at });
  scheduleRender();
}

/** A task's log since its last start (the TUI opened after it ran, or mid-run). */
function loadHistory(k: TaskKey) {
  const p = P();
  p.loaded[k] = true;
  const lines = readTail(logPaths(TASKS[k].name).out, 256 * 1024) || [];
  let from = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/\[supervisor\] started/.test(lines[i])) { from = i; break; }
  }
  p.lines[k] = lines.slice(from).map((raw) => {
    const m = STAMP_RE.exec(raw);
    const at = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]).getTime() : null;
    return { text: m ? raw.slice(m[0].length) : raw, at };
  }).slice(-MAX_LINES);
}

/** Type errors in the check's output ("error TS2345: …"). */
export const typeErrors = () => P().lines.check.filter((l) => /error TS\d+/.test(l.text)).length;

// ─── end of a task (health.ts samples the supervisor every 2s) ──────────────

export function tasksSampled() {
  const p = P();
  for (const k of TASK_KEYS) {
    const now = taskRunning(k);
    if (p.running[k] && !now) ended(k);
    p.running[k] = now;
  }
}

function ended(k: TaskKey) {
  const t = taskProc(k);
  if (!t) return;
  const secs = t.startedAt && t.exitedAt ? Math.round((t.exitedAt - t.startedAt) / 1000) : null;
  const took = secs != null ? ` in ${secs}s` : "";
  const stopped = !!t.exitSignal || P().lines[k].some((l) => /^\[supervisor\] stopped after/.test(l.text));
  const ok = t.exitCode === 0;
  const lastErrors = () => P().lines[k].map((l) => stripAnsi(l.text))
    .filter((x) => /error|failed|✗|❌/i.test(x) && !/^\[supervisor\]/.test(x)).slice(-3).join(" · ");

  if (stopped && !ok) {
    notice(k === "build" ? "The build was stopped. The live release did not change." : `${TASKS[k].label} was stopped.`, "info", TASKS[k].label);
    return render();
  }
  if (k === "build") {
    const tag = serverState()?.build?.tag;
    if (ok) notice(`The build finished${took}. Release ${tag || "(new)"} is live and the server reloaded with it.`, "ok", "Build");
    else notice(`The build failed (exit ${t.exitCode ?? "?"})${took}. The live release did not change. ${lastErrors()} — see CODE › Build.`, "error", "Build");
  } else if (k === "install") {
    if (ok) notice(`Dependencies installed${took}. Restart the server (SERVER › Restart) so it loads what changed.`, "ok", "Install");
    else notice(`bun install failed (exit ${t.exitCode ?? "?"}). ${lastErrors()} — see CODE › Install.`, "error", "Install");
  } else if (k === "check") {
    const n = typeErrors();
    if (ok) notice(`Check passed${took}: types, lint and layers.`, "ok", "Check");
    else notice(`Check found ${n ? `${n} type error${n === 1 ? "" : "s"}` : "problems"}${took} — see CODE › Check.`, "error", "Check");
  } else {
    // A console command: the status line says how it ended (its output is in the pane).
    state.message = ok ? `command finished${took}` : `command failed (exit ${t.exitCode ?? "?"})`;
    state.messageKind = ok ? "ok" : "error";
  }
  render();
}

// ─── running a task ──────────────────────────────────────────────────────────

async function startTask(k: TaskKey, args: string[], env: Record<string, string> = {}) {
  const p = P();
  try {
    p.lines[k] = [];
    p.scroll[k] = 0;
    p.pane = k; // its output, live
    await ensureSupervisor(); // subscribed before it starts: no line is missed
    await startTaskProcess({ name: TASKS[k].name, args, env });
    p.running[k] = true;
    state.message = `${TASKS[k].label.toLowerCase()} started — it goes on if you close the TUI`;
    state.messageKind = "ok";
  } catch (err) {
    notice(`${TASKS[k].label} could not start: ${errText(err)}`, "error", TASKS[k].label);
  }
  await sampleNow();
  render();
}

/** Can `k` start now? Says why not (notice) and returns false. */
function canStart(k: TaskKey) {
  if (NO_SUPERVISOR) {
    notice("The supervisor is off for this TUI (LOOPAR_TUI_NO_SUPERVISOR): run the command in a terminal.", "warn", TASKS[k].label);
    return false;
  }
  if (taskRunning(k)) {
    notice(`${TASKS[k].label} is already running. Wait for it, or stop it (x).`, "info", TASKS[k].label);
    return false;
  }
  // A build and an install both rewrite what the other reads (node_modules, build/).
  const lock = serverState()?.build?.lock || readBuildLock(ROOT);
  if (k === "install" && (taskRunning("build") || lock)) {
    notice(`A build is running${lock?.initiator ? ` (started from ${lock.initiator})` : ""}: install once it finishes.`, "info", "Install");
    return false;
  }
  if (k === "build" && taskRunning("install")) {
    notice("An install is running: build once it finishes.", "info", "Build");
    return false;
  }
  if (k === "build" && lock) {
    notice(`A build is already running${lock.initiator ? ` (started from ${lock.initiator})` : ""}. Wait for it to finish.`, "info", "Build");
    return false;
  }
  return true;
}

function confirm(title, question, yesLabel, onYes) {
  state.mode = "confirm";
  state.confirm = { title, question, yesLabel, noLabel: " Cancel ", noColor: "gray", hint: "Y / Enter yes · N / Esc cancel", onYes };
  return render();
}

/** "erp, styles": what a build would bring in. */
export const changedApps = (check: BuildStatus) =>
  [...new Set(check.changes.map((c) => (c.reason === "styles" ? "styles" : c.app)))].join(", ");

export function requestBuild() {
  if (!canStart("build")) return render();
  let dev = false;
  try { dev = coreEnv() !== "production"; } catch { /* no config */ }
  const check = serverState()?.build?.check;
  const pending = check?.state === "outdated" ? ` Changed since the last one: ${changedApps(check)}.`
    : check?.state === "current" ? " The live one already matches the code: a restart is enough for server changes." : "";
  return confirm("Build", dev
    ? `Build a new release (client + server) and make it the live one?${pending} The server runs in development: the release is used once you switch to production, and the server restarts at the end. It goes on if you close the TUI.`
    : `Build a new release (client + server) and make it the live one?${pending} The server keeps serving the current release while it builds and reloads at the end without a gap. It goes on if you close the TUI.`,
  " ⚒ Build ", () => startTask("build", ["run", "build"], { BUILD_INITIATOR: "tui" }));
}

export function requestInstall() {
  if (!canStart("install")) return render();
  return confirm("Install",
    "Run bun install? It installs what package.json asks for and updates bun.lock if it changed. The running server keeps what it loaded: restart it afterwards to use new packages.",
    " ⬇ Install ", () => startTask("install", ["install"]));
}

/** The check changes nothing: it starts without asking. */
export function requestCheck() {
  if (!canStart("check")) return render();
  return startTask("check", ["run", "check"]);
}

/** Stop the task in the pane (or the only one running). */
export function requestStop() {
  const p = P();
  const k = taskRunning(p.pane) ? p.pane : runningTask();
  if (!k) {
    const lock = serverState()?.build?.lock;
    notice(lock ? `The build running was started from ${lock.initiator || "another place"} (pid ${lock.pid}); stop it there.` : "Nothing is running.", "info", "Stop");
    return render();
  }
  const stop = async () => {
    try { await stopProcess(TASKS[k].name); }
    catch (err) { notice(errText(err), "error", TASKS[k].label); }
    await sampleNow();
    render();
  };
  if (k === "check" || k === "cmd") return stop();
  return confirm(TASKS[k].label,
    k === "build" ? "Stop the build? The live release stays as it is." : "Stop bun install? node_modules may be left half updated: run it again afterwards.",
    " ■ Stop ", stop);
}

// ─── console ─────────────────────────────────────────────────────────────────

/** Words of a command line; "double" or 'single' quotes keep spaces. */
export function tokenize(text: string) {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

// CLI commands that make no sense here, and where to go instead.
const NOT_HERE: Record<string, string> = {
  start: "You are in the TUI already.",
  supervisor: "Moving the supervisor stops this console's commands too. Use SERVER › Install supervisor, or run it in a terminal.",
  logs: "The logs follow forever here: use SERVER › Logs (all processes: a).",
};

/** Run what was typed: a CLI command (`backup list dev`), `loopar …` or `bun …`. */
export function runCommand(text = P().input) {
  const p = P();
  const words = tokenize(text.trim());
  if (!words.length) return render();
  if (words[0] === "loopar") words.shift();
  if (!words.length) return render();
  if (NOT_HERE[words[0]]) {
    notice(NOT_HERE[words[0]], "info", "Console");
    return render();
  }
  if (words[0] === "stop" && words.includes("--all")) {
    notice("That stops the supervisor, which runs this console's commands. Use SERVER › Restart › Core + supervisor, or run it in a terminal.", "info", "Console");
    return render();
  }
  if (!canStart("cmd")) return render();
  p.history = [...p.history.filter((h) => h !== text.trim()), text.trim()].slice(-50);
  p.histIdx = null;
  p.input = "";
  const args = words[0] === "bun" ? words.slice(1) : ["bin/cli/index.js", ...words];
  return startTask("cmd", args);
}

/** Keys while the Console pane is open: the input line gets the typing. Returns true when handled. */
export function consoleKey(ch: string | null, seq: string) {
  const p = P();
  if (seq === "\r" || ch === "\r") { runCommand(); return true; }
  if (ch === "\x7f" || ch === "\b") { p.input = p.input.slice(0, -1); render(); return true; }
  if (seq === "\x1b") { if (p.input) { p.input = ""; p.histIdx = null; render(); return true; } return false; }
  if (seq === "\x1b[A" || seq === "\x1b[B") { // history
    if (!p.history.length) return true;
    const up = seq === "\x1b[A";
    let i = p.histIdx === null ? (up ? p.history.length - 1 : null) : p.histIdx + (up ? -1 : 1);
    if (i !== null && i >= p.history.length) i = null;
    if (i !== null) i = Math.max(0, i);
    p.histIdx = i;
    p.input = i === null ? "" : p.history[i];
    render();
    return true;
  }
  if (ch && /^[\x20-\x7e]$/.test(ch) && ch.length === 1) { p.input += ch; p.histIdx = null; render(); return true; }
  return false;
}

/** The CLI's help, once (it is the list of what the console runs). */
function loadHelp() {
  const p = P();
  if (p.help) return;
  p.help = [];
  execFile(process.execPath, [path.join(ROOT, "bin/cli/index.js"), "help"], {
    cwd: ROOT, env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" }, timeout: 15000,
  }, (_err, stdout) => {
    p.help = stripAnsi(String(stdout || "")).split("\n");
    if (state.view === "code") render();
  });
}

// ─── git (where the code stands) ─────────────────────────────────────────────

let gitAt = 0;
function git(args: string[]) {
  return new Promise<string | null>((resolve) => {
    execFile("git", args, { cwd: ROOT, timeout: 5000 }, (err, out) => resolve(err ? null : String(out)));
  });
}

async function loadGit() {
  if (Date.now() - gitAt < GIT_EVERY_MS) return;
  gitAt = Date.now();
  const [branch, status, last] = await Promise.all([
    git(["rev-parse", "--abbrev-ref", "HEAD"]),
    git(["status", "--porcelain"]),
    git(["log", "-1", "--format=%h %s"]),
  ]);
  P().git = branch == null ? null : {
    branch: branch.trim(),
    changed: (status || "").split("\n").filter(Boolean).length,
    last: (last || "").trim(),
  };
  if (state.view === "code") render();
}

// ─── the section ─────────────────────────────────────────────────────────────

let gitTimer: ReturnType<typeof setInterval> | null = null;

export function openCode() {
  const p = P();
  state.view = "code";
  for (const k of TASK_KEYS) if (!p.loaded[k]) loadHistory(k);
  if (p.pane === "cmd") loadHelp();
  void loadGit();
  gitTimer ??= setInterval(() => { if (state.view === "code") void loadGit(); }, GIT_EVERY_MS);
  render();
  void sampleNow();
}

export function setCodePane(k: TaskKey) {
  P().pane = k;
  if (k === "cmd") loadHelp();
  render();
}

/** Scroll the pane: delta < 0 older, > 0 newer; ±Infinity ends (Infinity follows). */
export function scrollCode(delta: number) {
  const p = P();
  const k = p.pane;
  p.scroll[k] = delta === Infinity ? 0 : Math.max(0, p.scroll[k] - (delta === -Infinity ? 1e9 : delta));
  render();
}

/** At boot: a task that runs (or ran) shows its output and is followed to the end. */
export function initCode() {
  const p = P();
  for (const k of TASK_KEYS) {
    if (taskRunning(k)) { p.running[k] = true; loadHistory(k); }
  }
}
