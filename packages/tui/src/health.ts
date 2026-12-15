/**
 * Server tab — the health of the server and its build, like `pm2 monit`:
 *
 *   processes  every supervised process with status, uptime, restarts, CPU
 *              and memory, the processes below it (sibling cores, esbuild…)
 *              and the supervisor itself — measured by the supervisor (stats)
 *   core       what only the core knows: heap, event-loop lag, requests in
 *              flight, tenants loaded (core/server/health-ipc.ts)
 *   system     the machine: CPU, load, memory, swap, disk, uptime
 *   build      the live release, what waits for a build, and a build run
 *              from here (`loopar-build` under the supervisor, so it goes on
 *              when the TUI closes) with its output live
 *
 * It samples every POLL_MS while the tab is open, and while a build runs
 * (to tell when it ends) whatever tab is open.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { connect, type SupervisorConnection } from "loopar/bin/supervisor/client";
import { logPaths, type SupervisorStats } from "loopar/bin/supervisor/protocol";
import { CORE_PROCESS_NAME, BUILD_PROCESS_NAME, startBuildProcess, stopProcess } from "loopar/bin/process-manager";
import { readBuildPending } from "loopar/bin/build-pending";
import { readBuildLock } from "loopar/bin/build-lock";
import { readTail, STAMP_RE } from "loopar/core/logging/tenant-log";
import { coreEnv } from "loopar/core/config/core-config";
import { state, NO_SUPERVISOR } from "./state.ts";
import { render } from "./render.ts";
import { notice, errText } from "./notice.ts";
import { openLogs, closeLogs, reloadLogs } from "./logs.ts";

const ROOT = process.cwd();
const POLL_MS = 2000;
const HISTORY = 150; // samples: 5 minutes
const MAX_BUILD_LINES = 600;
const HEALTH_TIMEOUT_MS = 1500;

export interface ServerState {
  stats: SupervisorStats | null;
  supervisor: boolean | null; // null: not asked yet
  health: any | null; // CoreHealth (core/server/health-ipc.ts)
  healthNote: string;
  /** Why `stats` gave nothing (an older supervisor without it, …). */
  statsNote: string;
  system: ReturnType<typeof systemStats> | null;
  build: ReturnType<typeof buildInfo> | null;
  hist: { cpu: number[]; mem: number[]; lag: number[]; host: number[] };
  buildLines: Array<{ text: string; at: number | null }>;
  /** The supervised build was running at the last sample. */
  building: boolean;
  buildScroll: number; // lines up from the bottom (0 = following)
}

function S(): ServerState {
  state.server ??= {
    stats: null, supervisor: null, health: null, healthNote: "", statsNote: "", system: null, build: null,
    hist: { cpu: [], mem: [], lag: [], host: [] },
    buildLines: [], building: false, buildScroll: 0,
  };
  return state.server;
}

export const serverState = () => state.server as ServerState | null;

// ─── supervisor connection (one, kept while the TUI lives) ───────────────────

let conn: SupervisorConnection | null = null;
let connecting: Promise<SupervisorConnection | null> | null = null;
const waiting = new Map<string, (d: any) => void>();
let renderQueued = false;

function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  setTimeout(() => { renderQueued = false; if (state.view === "server") render(); }, 120);
}

function onLog(name: string, _stream: string, line: string, at: number) {
  if (name !== BUILD_PROCESS_NAME) return;
  const s = S();
  if (/^\[supervisor\] started/.test(line)) { s.buildLines = []; s.buildScroll = 0; }
  s.buildLines.push({ text: line, at });
  if (s.buildLines.length > MAX_BUILD_LINES) s.buildLines.splice(0, s.buildLines.length - MAX_BUILD_LINES);
  scheduleRender();
}

function onMessage(name: string, msg: any) {
  if (name !== CORE_PROCESS_NAME) return;
  const d = msg?.data;
  if (d?.topic !== "loopar:health:reply") return;
  const done = waiting.get(d.id);
  if (done) { waiting.delete(d.id); done(d); }
}

async function supervisor(): Promise<SupervisorConnection | null> {
  if (NO_SUPERVISOR) return null;
  if (conn) return conn;
  connecting ??= (async () => {
    try {
      const c = await connect({ autostart: false });
      await c.request("subscribe");
      c.onLog(onLog);
      c.onMessage(onMessage);
      c.onClose(() => { if (conn === c) conn = null; });
      conn = c;
      return c;
    } catch {
      return null;
    } finally {
      connecting = null;
    }
  })();
  return connecting;
}

async function askHealth(c: SupervisorConnection): Promise<{ health: any; note: string }> {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const reply = new Promise<any>((resolve) => {
    const timer = setTimeout(() => { waiting.delete(id); resolve(null); }, HEALTH_TIMEOUT_MS);
    waiting.set(id, (d) => { clearTimeout(timer); resolve(d); });
  });
  try {
    await c.request("send", { name: CORE_PROCESS_NAME, data: { type: "process:msg", topic: "loopar:health", data: { id } } });
  } catch {
    waiting.delete(id);
    return { health: null, note: "the core is not running" };
  }
  const d = await reply;
  if (!d) return { health: null, note: "the core does not answer health requests — restart it to load this version" };
  if (!d.ok) return { health: null, note: d.error || "the core refused" };
  return { health: d.health, note: "" };
}

// ─── machine and build ───────────────────────────────────────────────────────

let lastCpuTimes: { idle: number; total: number } | null = null;

function hostCpuPercent() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) {
    const t = c.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  const prev = lastCpuTimes;
  lastCpuTimes = { idle, total };
  if (!prev || total <= prev.total) return null;
  return Math.max(0, Math.min(100, (1 - (idle - prev.idle) / (total - prev.total)) * 100));
}

/**
 * macOS: "Memory Used" as Activity Monitor counts it — app (anonymous) +
 * wired + compressed pages. os.freemem() only counts free pages, and macOS
 * keeps memory full of cache, so it always looked ~100% used.
 */
function macMemUsed() {
  try {
    const r = spawnSync("vm_stat", { encoding: "utf8", timeout: 1000 });
    const text = r.stdout || "";
    const page = Number(/page size of (\d+)/.exec(text)?.[1] || 16384);
    const n = (k: string) => Number(new RegExp(`${k}:\\s+(\\d+)`).exec(text)?.[1] || 0);
    const used = (n("Anonymous pages") - n("Pages purgeable") + n("Pages wired down") + n("Pages occupied by compressor")) * page;
    return used > 0 ? used : null;
  } catch {
    return null;
  }
}

function linuxMemInfo() {
  try {
    const kb = (k: string, text: string) => Number(new RegExp(`^${k}:\\s+(\\d+)`, "m").exec(text)?.[1] || 0) * 1024;
    const t = fs.readFileSync("/proc/meminfo", "utf8");
    return { total: kb("MemTotal", t), available: kb("MemAvailable", t), swapTotal: kb("SwapTotal", t), swapFree: kb("SwapFree", t) };
  } catch {
    return null;
  }
}

export function systemStats() {
  const cpus = os.cpus();
  let mem = { total: os.totalmem(), used: os.totalmem() - os.freemem() };
  let swap: { total: number; used: number } | null = null;
  if (process.platform === "darwin") {
    const used = macMemUsed();
    if (used != null) mem = { total: os.totalmem(), used: Math.min(used, os.totalmem()) };
  }
  if (process.platform === "linux") {
    const m = linuxMemInfo();
    if (m?.total) {
      // MemAvailable counts the page cache as free (it is): "free" alone looks always full.
      mem = { total: m.total, used: m.total - m.available };
      if (m.swapTotal) swap = { total: m.swapTotal, used: m.swapTotal - m.swapFree };
    }
  }
  let disk: { total: number; free: number } | null = null;
  try {
    const f = fs.statfsSync(ROOT);
    disk = { total: f.blocks * f.bsize, free: f.bavail * f.bsize };
  } catch { /* not available */ }
  return {
    host: os.hostname(),
    os: `${os.type()} ${os.release()}`,
    arch: os.arch(),
    cpus: cpus.length,
    model: (cpus[0]?.model || "").replace(/\s+/g, " ").trim(),
    cpu: hostCpuPercent(),
    load: os.loadavg(),
    mem, swap, disk,
    uptime: os.uptime(),
  };
}

/** "2026-12-14_00-42-23" (UTC, bin/build/lib/release.ts) → ms. */
function tagTime(tag: string | null) {
  const m = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})$/.exec(tag || "");
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

export function buildInfo() {
  let tag: string | null = null;
  try { tag = path.basename(fs.readlinkSync(path.join(ROOT, "dist"))); } catch { /* no release yet */ }
  let releases = 0;
  try { releases = fs.readdirSync(path.join(ROOT, "build", "releases")).filter((n) => !n.startsWith("_legacy_") && !n.startsWith(".")).length; } catch { /* none */ }
  return {
    tag,
    tagAt: tagTime(tag),
    releases,
    pending: readBuildPending(ROOT),
    lock: readBuildLock(ROOT),
  };
}

/** The build's own log since its last start (when the tab opens, or the TUI starts, mid-build). */
function loadBuildHistory() {
  const s = S();
  const lines = readTail(logPaths(BUILD_PROCESS_NAME).out, 128 * 1024) || [];
  let from = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/\[supervisor\] started/.test(lines[i])) { from = i; break; }
  }
  s.buildLines = lines.slice(from).map((raw) => {
    const m = STAMP_RE.exec(raw);
    const at = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]).getTime() : null;
    return { text: m ? raw.slice(m[0].length) : raw, at };
  }).slice(-MAX_BUILD_LINES);
}

// ─── sampling ────────────────────────────────────────────────────────────────

const push = (arr: number[], v: number) => { arr.push(v); if (arr.length > HISTORY) arr.shift(); };

export const buildProc = () => serverState()?.stats?.processes.find((p) => p.name === BUILD_PROCESS_NAME) || null;
const procRunning = (p) => !!p && (p.status === "online" || p.status === "launching");

/** A build runs: ours (supervised) or another one holding the lock (the App Manager, a console). */
export function buildRunning() {
  const s = serverState();
  return procRunning(buildProc()) || !!s?.build?.lock;
}

let timer: ReturnType<typeof setInterval> | null = null;
let ticking = false;

async function tick() {
  if (ticking) return;
  const s = S();
  if (state.view !== "server" && !s.building && !s.build?.lock) return;
  ticking = true;
  try {
    const c = await supervisor();
    s.supervisor = !!c;
    s.statsNote = "";
    s.stats = c ? await c.request<SupervisorStats>("stats").catch((e) => {
      s.statsNote = /unknown command/.test(e?.message || "")
        ? "the supervisor runs an older version — run `bun run kill`, then `bun run start`"
        : e?.message || String(e);
      return null;
    }) : null;
    const core = s.stats?.processes.find((p) => p.name === CORE_PROCESS_NAME);
    if (s.statsNote) {
      s.health = null;
      s.healthNote = "unknown until the supervisor is restarted";
    } else if (c && core?.status === "online") {
      const h = await askHealth(c);
      s.health = h.health;
      s.healthNote = h.note;
    } else {
      s.health = null;
      s.healthNote = NO_SUPERVISOR ? "the supervisor is off for this TUI" : "the core is not running";
    }
    s.system = systemStats();
    s.build = buildInfo();

    if (core?.cpu != null) push(s.hist.cpu, core.cpu);
    if (core) push(s.hist.mem, core.rss);
    if (s.health) push(s.hist.lag, s.health.lag.now);
    if (s.system.cpu != null) push(s.hist.host, s.system.cpu);

    // The supervised build ended since the last sample: say how.
    const b = buildProc();
    const now = procRunning(b);
    if (s.building && !now && b) buildEnded(b);
    s.building = now;
  } finally {
    ticking = false;
  }
  if (state.view === "server") render();
}

function ensurePolling() {
  timer ??= setInterval(() => { void tick(); }, POLL_MS);
}

function buildEnded(b) {
  const secs = b.startedAt && b.exitedAt ? Math.round((b.exitedAt - b.startedAt) / 1000) : null;
  const took = secs != null ? ` in ${secs}s` : "";
  const tag = serverState()?.build?.tag;
  if (b.exitCode === 0) {
    notice(`The build finished${took}. Release ${tag || "(new)"} is live and the server reloaded with it.`, "ok", "Build");
  } else if (b.exitSignal || b.status === "stopped") {
    notice("The build was stopped. The live release did not change.", "info", "Build");
  } else {
    const errs = (serverState()?.buildLines || []).map((l) => l.text)
      .filter((t) => /error|failed|✗|❌/i.test(t)).slice(-3).join(" · ");
    notice(`The build failed (exit ${b.exitCode ?? "?"})${took}. The live release did not change.${errs ? ` ${errs}` : ""} See its output in the Server tab.`, "error", "Build");
  }
}

// ─── the tab ─────────────────────────────────────────────────────────────────

export function openServer() {
  const s = S();
  state.view = "server";
  if (!s.buildLines.length) loadBuildHistory();
  // The Logs pane: the core's stream (a tenant's panel may have had it).
  if (!state.logs || state.logs.embedded) void openLogs(CORE_PROCESS_NAME);
  ensurePolling();
  render();
  void tick();
}

/** Leaving the tab: its log stream goes (the tenant panel opens its own). */
export function closeServer() {
  if (state.logs && !state.logs.embedded) closeLogs();
}

/** The server's logs in the pane: the core's, or every process's (`all`). */
export function showServerLogs(all = false) {
  if (state.view !== "server") openServer();
  state.serverPane = "logs";
  const L = state.logs;
  if (!L || L.embedded || !!L.name === all) void openLogs(all ? null : CORE_PROCESS_NAME);
  render();
}

export function setPane(pane: "logs" | "build") {
  state.serverPane = pane;
  render();
}

/** z: the pane fills the tab (the numbers hide), or not. */
export function togglePaneMax() {
  state.serverMax = !state.serverMax;
  render();
}

/** Logs pane: the core only ⇄ every process, merged. */
export function togglePaneScope() {
  const L = state.logs;
  void openLogs(L && !L.embedded && L.name ? null : CORE_PROCESS_NAME);
}

/** Scroll the active pane: delta < 0 older (pauses following), > 0 newer; ±Infinity ends. */
export function scrollPane(delta: number) {
  if (state.serverPane === "build") {
    const s = S();
    s.buildScroll = delta === Infinity ? 0 : Math.max(0, s.buildScroll - (delta === -Infinity ? 1e9 : delta));
    return render();
  }
  const L = state.logs;
  if (!L || L.embedded) return;
  if (delta === Infinity) { L.follow = true; return render(); }
  if (delta < 0) L.follow = false;
  L.scroll = delta === -Infinity ? 0 : Math.max(0, (L.scroll || 0) + delta); // render clamps and resumes at the bottom
  render();
}

export function refreshServer() {
  if (state.logs && !state.logs.embedded) reloadLogs();
  void tick();
}

/** The supervisor was restarted: drop its old connection, read everything again. */
export function afterSupervisorRestart() {
  try { conn?.close(); } catch { /* closed */ }
  conn = null;
  const s = S();
  s.statsNote = "";
  if (state.logs && !state.logs.embedded) reloadLogs();
  void tick();
}

// ─── build actions ───────────────────────────────────────────────────────────

export function requestBuild() {
  const s = S();
  const lock = s.build?.lock || readBuildLock(ROOT);
  if (procRunning(buildProc()) || lock) {
    const from = lock?.initiator ? ` (started from ${lock.initiator})` : "";
    notice(`A build is already running${from}. Wait for it to finish.`, "info", "Build");
    return render();
  }
  if (NO_SUPERVISOR) {
    notice("The supervisor is off for this TUI (LOOPAR_TUI_NO_SUPERVISOR). Run `bun run build` in a terminal.", "warn", "Build");
    return render();
  }
  let dev = false;
  try { dev = coreEnv() !== "production"; } catch { /* no config */ }
  const pending = s.build?.pending?.length ? ` ${s.build.pending.length} change(s) wait for it.` : "";
  state.mode = "confirm";
  state.confirm = {
    title: "Build",
    question: dev
      ? `Build a new release (client + server) and make it the live one?${pending} The server runs in development: the release is used once you switch to production, and the server restarts at the end. It goes on if you close the TUI.`
      : `Build a new release (client + server) and make it the live one?${pending} The server keeps serving the current release while it builds and reloads at the end without a gap. It goes on if you close the TUI.`,
    yesLabel: " ⚒ Build ",
    noLabel: " Cancel ",
    noColor: "gray",
    hint: "Y / Enter build · N / Esc cancel",
    onYes: () => startBuild(),
  };
  return render();
}

async function startBuild() {
  const s = S();
  try {
    s.buildLines = [];
    s.buildScroll = 0;
    state.serverPane = "build"; // its output, live
    await supervisor(); // subscribed before it starts: no line is missed
    await startBuildProcess({ initiator: "tui" });
    s.building = true;
    state.message = "build started — it goes on if you close the TUI";
    state.messageKind = "ok";
  } catch (err) {
    notice(`The build could not start: ${errText(err)}`, "error", "Build");
  }
  ensurePolling();
  await tick();
  render();
}

export function requestStopBuild() {
  const s = S();
  if (!procRunning(buildProc())) {
    const lock = s.build?.lock;
    notice(lock
      ? `This build was started from ${lock.initiator || "another place"} (pid ${lock.pid}); stop it there.`
      : "No build is running.", "info", "Build");
    return render();
  }
  state.mode = "confirm";
  state.confirm = {
    title: "Build",
    question: "Stop the build? The live release stays as it is.",
    yesLabel: " ■ Stop ",
    yesColor: "red",
    noLabel: " Keep building ",
    noColor: "gray",
    onYes: async () => {
      try { await stopProcess(BUILD_PROCESS_NAME); }
      catch (err) { notice(errText(err), "error", "Build"); }
      await tick();
      render();
    },
  };
  return render();
}

/** The TUI starts mid-build (or after one it started): follow it to the end. */
export async function watchBuildAtBoot() {
  if (NO_SUPERVISOR) return;
  const c = await supervisor();
  if (!c) return;
  const s = S();
  s.stats = await c.request<SupervisorStats>("stats").catch(() => null);
  s.build = buildInfo();
  if (procRunning(buildProc())) {
    s.building = true;
    loadBuildHistory();
    ensurePolling();
  }
}
