/**
 * Server section — the health of the server, like `pm2 monit`, and the
 * alerts shown from every section:
 *
 *   processes  every supervised process with status, uptime, restarts, CPU
 *              and memory, the processes below it (sibling cores, esbuild…)
 *              and the supervisor itself — measured by the supervisor (stats)
 *   core       what only the core knows: heap, event-loop lag, requests in
 *              flight, tenants loaded (core/server/health-ipc.ts)
 *   system     the machine: CPU, load, memory, swap, disk, uptime
 *   https      the edge's certificates; backups: every tenant's
 *   release    the live one and what waits for a build (the CODE section
 *              builds, installs and checks: code.ts)
 *
 * It samples every POLL_MS from every section: the rail's badges, the
 * alerts and the end of a CODE task need it.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { connect, type SupervisorConnection } from "loopar/bin/supervisor/client";
import { type SupervisorStats } from "loopar/bin/supervisor/protocol";
import { serviceStatus, serviceSummary, type ServiceStatus, type ServiceSummary } from "loopar/bin/supervisor/service";
import { CORE_PROCESS_NAME } from "loopar/bin/process-manager";
import { coreEnv } from "loopar/core/config/core-config";
import { checkBuild, type BuildStatus } from "loopar/bin/build-inputs";
import { readBuildLock } from "loopar/bin/build-lock";
import { listReleases, liveRelease, tagTime } from "loopar/bin/releases";
import { tenants } from "loopar/bin/tenant/tenant-builder";
import { CertStore } from "loopar/core/edge/cert-store";
import { domainStatus, isPublicDomain } from "loopar/core/edge/edge";
import { backupLib } from "./lazy.ts";
import { edgeEnabled, edgeConfig } from "loopar/core/config/core-config";
import { state, NO_SUPERVISOR } from "./state.ts";
import { silenced } from "./term.ts";
import { render } from "./render.ts";
import { notice } from "./notice.ts";
import { openLogs, closeLogs, reloadLogs } from "./logs.ts";
import { taskLog, tasksSampled, initCode } from "./code.ts";

const ROOT = process.cwd();
const POLL_MS = 2000;
/** Samples kept for the graphs: 5 minutes at POLL_MS. */
export const HISTORY = 150;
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
  certs: ReturnType<typeof certsInfo> | null;
  backups: TenantBackupInfo[] | null;
  alerts: Alert[];
  /** systemd / launchd: do they keep the supervisor alive? */
  service: ServiceStatus | null;
  /** The core's crash count at the last sample (null before the first). */
  crashes: number | null;
}

function S(): ServerState {
  state.server ??= {
    stats: null, supervisor: null, health: null, healthNote: "", statsNote: "", system: null, build: null,
    hist: { cpu: [], mem: [], lag: [], host: [] },
    certs: null, backups: null, alerts: [], service: null, crashes: null,
  };
  return state.server;
}

/** The boot service is read now and then; sooner while it doesn't match what runs. */
const SERVICE_EVERY_MS = 30_000;
const SERVICE_SETTLING_MS = 5_000;
let serviceAt = 0;

/** The boot service in a few words; null until it was read. */
export function bootSummary(s = serverState()): ServiceSummary | null {
  if (!s?.service) return null;
  let production = false;
  try { production = coreEnv() === "production"; } catch { /* no core config */ }
  return serviceSummary(s.service, { daemonPid: s.stats?.daemon.pid ?? null, production });
}

export const serverState = () => state.server as ServerState | null;

// ─── supervisor connection (one, kept while the TUI lives) ───────────────────

let conn: SupervisorConnection | null = null;
let connecting: Promise<SupervisorConnection | null> | null = null;
const waiting = new Map<string, (d: any) => void>();


/** Every line of every supervised process: the CODE tasks' go to their panes. */
function onLog(name: string, _stream: string, line: string, at: number) {
  taskLog(name, line, at);
}

function onMessage(name: string, msg: any) {
  if (name !== CORE_PROCESS_NAME) return;
  const d = msg?.data;
  if (d?.topic !== "loopar:health:reply") return;
  const done = waiting.get(d.id);
  if (done) { waiting.delete(d.id); done(d); }
}

/** The one supervisor connection (subscribed: log lines and messages). */
export const ensureSupervisor = () => supervisor();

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

const BUILD_CHECK_EVERY_MS = 20_000;
let buildCheck: BuildStatus | null = null;
let buildCheckAt = 0;
let buildCheckTag: string | null = null;

/** Does the code need a build? Asked on the CODE section only (it compiles the stylesheet, in its own process). */
function refreshBuildCheck(tag: string | null) {
  if (state.view !== "code") return;
  if (tag === buildCheckTag && Date.now() - buildCheckAt < BUILD_CHECK_EVERY_MS) return;
  if (tag !== buildCheckTag) buildCheck = null;
  buildCheckTag = tag;
  buildCheckAt = Date.now();
  void checkBuild(ROOT).then((status) => {
    buildCheck = status;
    const build = S().build;
    if (build) build.check = status;
    if (state.view === "code") render();
  });
}

export function buildInfo() {
  const releases = listReleases(ROOT);
  const tag = liveRelease(ROOT);
  if (tag) refreshBuildCheck(tag);
  return {
    tag,
    tagAt: tagTime(tag),
    releases,
    check: buildCheck,
    lock: readBuildLock(ROOT),
  };
}

// ─── HTTPS certificates (the core's edge: certs/, readable with the core up or down) ───

const CERTS_EVERY_MS = 60_000;
let certsAt = 0;

export function certsInfo() {
  let enabled = false, https = false, ca = "";
  try {
    enabled = edgeEnabled();
    const cfg = edgeConfig();
    https = !!cfg.https;
    ca = cfg.directoryUrl.includes("staging") ? "Let's Encrypt staging" : new URL(cfg.directoryUrl).host;
  } catch { /* no core config */ }
  // Every public domain of every tenant: its primary one and its websites' (multi-site).
  const owners = new Map<string, string>();
  try {
    for (const t of tenants()) {
      for (const d of [t.domain, ...Object.keys(t.sites || {})]) {
        const dom = String(d || "").toLowerCase();
        if (dom && isPublicDomain(dom) && !owners.has(dom)) owners.set(dom, t.name);
      }
    }
  } catch { /* no catalog */ }
  const store = new CertStore(path.join(ROOT, "certs"));
  const list = [...owners.keys()].sort().map((d) => {
    let st;
    try { st = domainStatus(store, d, false); }
    catch { st = { domain: d, served: false, notAfter: null, daysLeft: null, issuer: null, lastError: "unreadable", nextAttempt: null }; }
    return { ...st, tenant: owners.get(d)! };
  });
  return { enabled, https, ca, list };
}

/** A tenant's certificates (its public domains), or null when HTTPS is off. */
export function tenantCerts(tenant: string) {
  const c = serverState()?.certs;
  if (!c?.enabled || !c.https) return null;
  return c.list.filter((d) => d.tenant === tenant);
}

/** The worst state of a tenant's certificates: "error" | "warn" | null (fine, none, or HTTPS off). */
export function tenantCertLevel(tenant: string): "error" | "warn" | null {
  const list = tenantCerts(tenant) || [];
  if (list.some((d) => d.daysLeft === null || d.daysLeft < 7)) return "error";
  if (list.some((d) => d.daysLeft < 14 || d.lastError)) return "warn";
  return null;
}

// ─── Backups of every tenant (their files and schedule) ─────────────────────

const BACKUPS_EVERY_MS = 5 * 60_000;
const OVERDUE_GRACE_MS = 2 * 3_600_000; // a scheduled backup may run a little after its slot
let backupsAt = 0;
let backupsLoading = false;

export interface TenantBackupInfo {
  tenant: string;
  last: { date: number; kind: string } | null;
  scheduled: boolean;
  frequency: string;
  /** The schedule asked for a backup that isn't there. */
  overdue: boolean;
  lastScheduled: number | null;
  error: string | null;
}

async function loadBackups() {
  if (backupsLoading) return;
  backupsLoading = true;
  try {
    const { listLocalBackups, readSettingsBare, lastSlot } = await backupLib();
    const now = new Date();
    const out: TenantBackupInfo[] = [];
    for (const r of state.rows) {
      const info: TenantBackupInfo = { tenant: r.name, last: null, scheduled: false, frequency: "", overdue: false, lastScheduled: null, error: null };
      try {
        const local = listLocalBackups(ROOT, r.name);
        if (local[0]) info.last = { date: +local[0].date, kind: local[0].kind };
        const sched = local.find((b) => b.kind === "scheduled");
        info.lastScheduled = sched ? +sched.date : null;
        // silenced: a database that doesn't answer would print over the screen.
        const settings = await silenced(() => readSettingsBare(ROOT, r.name));
        info.scheduled = !!settings.enabled;
        info.frequency = settings.frequency;
        if (info.scheduled) {
          const slot = +lastSlot(settings, now);
          info.overdue = +now > slot + OVERDUE_GRACE_MS && (!info.lastScheduled || info.lastScheduled < slot);
        }
      } catch (e) {
        info.error = (e as Error)?.message || String(e);
      }
      out.push(info);
    }
    S().backups = out;
    backupsAt = Date.now();
  } finally {
    backupsLoading = false;
  }
}

// ─── Alerts ──────────────────────────────────────────────────────────────────

export interface Alert { level: "error" | "warn"; text: string }

function computeAlerts(s: ServerState): Alert[] {
  const a: Alert[] = [];
  if (s.statsNote) a.push({ level: "warn", text: "old supervisor — Restart › Core + supervisor" });
  const core = s.stats?.processes.find((p) => p.name === CORE_PROCESS_NAME);
  if (s.stats && (!core || ["stopped", "errored"].includes(core.status))) a.push({ level: "error", text: "core down" });
  const crash = core?.lastCrash;
  if (crash && Date.now() - crash.at < 3_600_000) a.push({ level: "warn", text: `core crashed ${new Date(crash.at).toTimeString().slice(0, 5)}` });
  if (s.stats && bootSummary(s)?.level === "warn") {
    a.push({ level: "warn", text: s.service?.installed ? "supervisor outside its service" : "supervisor not installed" });
  }
  const y = s.system;
  if (y) {
    const pct = (used: number, total: number) => (total ? (used / total) * 100 : 0);
    const mem = pct(y.mem.used, y.mem.total);
    if (mem >= 80) a.push({ level: mem >= 90 ? "error" : "warn", text: `memory ${Math.round(mem)}%` });
    if (y.swap && pct(y.swap.used, y.swap.total) >= 50) a.push({ level: "warn", text: `swap ${Math.round(pct(y.swap.used, y.swap.total))}%` });
    if (y.disk) {
      const disk = pct(y.disk.total - y.disk.free, y.disk.total);
      if (disk >= 80) a.push({ level: disk >= 90 ? "error" : "warn", text: `disk ${Math.round(disk)}%` });
    }
  }
  if (s.health?.lag?.max >= 1000) a.push({ level: "warn", text: `loop lag ${s.health.lag.max} ms` });
  if (s.certs?.enabled && s.certs.https) {
    for (const c of s.certs.list) {
      if (c.daysLeft === null) a.push({ level: "error", text: `no certificate: ${c.domain}` });
      else if (c.daysLeft < 14) a.push({ level: c.daysLeft < 7 ? "error" : "warn", text: `cert ${c.domain}: ${c.daysLeft} days` });
      else if (c.lastError) a.push({ level: "warn", text: `cert ${c.domain}: renewal failed` });
    }
  }
  const overdue = (s.backups || []).filter((b) => b.overdue).map((b) => b.tenant);
  if (overdue.length) a.push({ level: "error", text: `backup overdue: ${overdue.join(", ")}` });
  return a;
}

// ─── sampling ────────────────────────────────────────────────────────────────

const push = (arr: number[], v: number) => { arr.push(v); if (arr.length > HISTORY) arr.shift(); };

let timer: ReturnType<typeof setInterval> | null = null;
let ticking = false;

async function tick() {
  if (ticking) return;
  const s = S();
  ticking = true;
  try {
    const c = await supervisor();
    s.supervisor = !!c;
    s.statsNote = "";
    s.stats = c ? await c.request<SupervisorStats>("stats").catch((e) => {
      s.statsNote = /unknown command/.test(e?.message || "")
        ? "the supervisor runs an older version — run `bun loopar stop --all`, then `bun run start`"
        : e?.message || String(e);
      return null;
    }) : null;
    const core = s.stats?.processes.find((p) => p.name === CORE_PROCESS_NAME);
    if (s.statsNote) {
      s.health = null;
      s.healthNote = "unknown until the supervisor is restarted";
    } else if (c && core?.status === "online" && state.view === "server") {
      const h = await askHealth(c);
      s.health = h.health;
      s.healthNote = h.note;
    } else {
      s.health = null;
      s.healthNote = NO_SUPERVISOR ? "the supervisor is off for this TUI" : "the core is not running";
    }
    const settling = !!s.stats && !!s.service?.installed && s.service.pid !== s.stats.daemon.pid;
    if (Date.now() - serviceAt > (settling ? SERVICE_SETTLING_MS : SERVICE_EVERY_MS)) {
      serviceAt = Date.now();
      s.service = await serviceStatus().catch(() => null);
    }
    s.system = systemStats();
    s.build = buildInfo();
    if (Date.now() - certsAt > CERTS_EVERY_MS) { s.certs = certsInfo(); certsAt = Date.now(); }
    if (Date.now() - backupsAt > BACKUPS_EVERY_MS && state.rows.length) void loadBackups();

    // The core exited on its own since the last sample: the supervisor brought it back.
    if (core && typeof core.crashes === "number") {
      if (s.crashes !== null && core.crashes > s.crashes && core.lastCrash) {
        const how = core.lastCrash.signal || `exit ${core.lastCrash.code}`;
        notice(`The core crashed (${how}) at ${new Date(core.lastCrash.at).toTimeString().slice(0, 8)} and the supervisor started it again. Its logs (SERVER › Logs) show why.`, "error", "Core crashed");
      }
      s.crashes = core.crashes;
    }

    if (core?.cpu != null) push(s.hist.cpu, core.cpu);
    if (core) push(s.hist.mem, core.rss);
    if (s.health) push(s.hist.lag, s.health.lag.now);
    if (s.system.cpu != null) push(s.hist.host, s.system.cpu);

    tasksSampled(); // a CODE task that ended says how
    s.alerts = computeAlerts(s);
  } finally {
    ticking = false;
  }
  // The rail shows the alert count and the build from every section.
  if (state.view !== "tests" || state.notice) render();
}

/** Sample now (after starting or stopping something). */
export const sampleNow = () => tick();

function ensurePolling() {
  timer ??= setInterval(() => { void tick(); }, POLL_MS);
}

// ─── the tab ─────────────────────────────────────────────────────────────────

export function openServer() {
  const s = S();
  state.view = "server";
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
  const L = state.logs;
  if (!L || L.embedded || !!L.name === all) void openLogs(all ? null : CORE_PROCESS_NAME);
  render();
}

/** z: the pane fills the tab (the numbers hide), or not. */
export function togglePaneMax() {
  state.serverMax = !state.serverMax;
  state.serverFocus = "logs";
  render();
}

/** Logs pane: the core only ⇄ every process, merged. */
export function togglePaneScope() {
  const L = state.logs;
  void openLogs(L && !L.embedded && L.name ? null : CORE_PROCESS_NAME);
}

/** ←/→: ↑↓ move the numbers (when they don't all fit) or the logs. */
export function focusServer(what: "numbers" | "logs") {
  state.serverFocus = what === "numbers" && state.numbersMax > 0 && !state.serverMax ? "numbers" : "logs";
  render();
}

/** Scroll the numbers; ±Infinity goes to the ends. */
export function scrollNumbers(delta: number) {
  state.numbersScroll = Math.min(state.numbersMax, Math.max(0, state.numbersScroll + delta));
  render();
}

/** Scroll the active pane: delta < 0 older (pauses following), > 0 newer; ±Infinity ends. */
export function scrollPane(delta: number) {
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
  serviceAt = 0;
  if (state.logs && !state.logs.embedded) reloadLogs();
  void tick();
}

/** At boot: start sampling (alerts and the rail, from every section); a task that runs is followed. */
export async function initHealth() {
  ensurePolling();
  if (NO_SUPERVISOR) return;
  const c = await supervisor();
  if (!c) return;
  const s = S();
  s.stats = await c.request<SupervisorStats>("stats").catch(() => null);
  s.build = buildInfo();
  initCode();
}
