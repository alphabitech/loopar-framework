/**
 * Loopar supervisor daemon — see protocol.ts.
 *
 *   bun packages/loopar/bin/supervisor/daemon.ts               detached (started by the CLI/TUI on demand)
 *   bun packages/loopar/bin/supervisor/daemon.ts --resurrect   also start the processes saved with `save`
 *                                                              (what the boot service runs, see service.ts)
 *
 * This process holds every site up, so it must outlive what goes wrong around
 * it: a full disk, a client that stops reading, two commands at once.
 */
import '../bun-path.ts';
import fs from 'node:fs';
import net from 'node:net';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { Database } from 'bun:sqlite';
import {
  SOCKET_PATH, PID_PATH, DUMP_PATH, CHILDREN_PATH, LOCK_PATH, LOG_DIR,
  ROTATE_BYTES, ROTATE_KEEP, SERVICE_RESTART_CODE, SHUTTING_DOWN,
  logPaths, stamp,
  type ProcessConfig, type ProcessInfo, type ProcessStatus, type SupervisorStats,
} from './protocol.ts';
import { sampleTrees } from './stats.ts';
import { noteInstance } from '../agent/instances.ts';

/** A log file being written, rotated when it grows past ROTATE_BYTES. */
interface LogFile {
  path: string;
  /** null while the file can't be written (full disk…): lines are dropped until `retryAt`. */
  stream: fs.WriteStream | null;
  bytes: number;
  retryAt: number;
  /** Lines dropped since the last write that worked, and why. */
  lost: number;
  reason: string;
  closed: boolean;
}

/** How bringing up a child ended. 'timeout': alive, but it never said 'ready'. */
type Outcome = 'ready' | 'timeout' | 'died' | 'interrupted';

interface Managed {
  config: ProcessConfig;
  /** The child that serves. */
  child: ChildProcess | null;
  /** The successor an overlap reload is bringing up; it becomes `child` once ready. */
  next: ChildProcess | null;
  /** Replaced children, still finishing their requests. */
  draining: Set<ChildProcess>;
  status: ProcessStatus;
  restarts: number;
  /** Consecutive crashes before being online, or soon after starting. */
  quickCrashes: number;
  startedAt: number | null;
  /** The current child got online. */
  wasOnline: boolean;
  restartTimer: ReturnType<typeof setTimeout> | null;
  /** Stop waiting for the child being brought up: a newer command decides. */
  interrupt: (() => void) | null;
  logs: { out: LogFile; err: LogFile } | null;
  /** How the last child ended. */
  exitCode: number | null;
  exitSignal: string | null;
  exitedAt: number | null;
  crashes: number;
  lastCrash: { at: number; code: number | null; signal: string | null } | null;
}

const procs = new Map<string, Managed>();
const subscribers = new Set<net.Socket>();

const DAEMON_STARTED_AT = Date.now();
const QUICK_CRASH_MS = 5000;
/** Exit code given to a child that could not even be spawned (what a shell uses). */
const SPAWN_FAILED = 127;
const MAX_QUICK_CRASHES = 15;
/** How long a log file that failed is left alone before trying again. */
const LOG_RETRY_MS = 10_000;
/** Lines waiting for a slow disk, per file; past it they are dropped. */
const MAX_LOG_BUFFER = 16 * 1024 * 1024;
/** Events waiting for a subscriber that doesn't read; past it, it is disconnected. */
const MAX_SUBSCRIBER_BUFFER = 8 * 1024 * 1024;
/** A line longer than this is split. */
const MAX_LINE = 1024 * 1024;

// Only the boot service passes --resurrect: systemd / launchd brings this process back.
const AS_SERVICE = process.argv.includes('--resurrect');

/** A child that never started (no such executable) has no pid. */
const alive = (child: ChildProcess | null | undefined): child is ChildProcess =>
  !!child?.pid && child.exitCode === null && child.signalCode === null;

/** Write a file whole or not at all: a crash half way never leaves a broken one. */
function writeAtomic(file: string, data: string) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    // Owner only: a process' env may hold secrets.
    fs.writeFileSync(tmp, data, { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* not written */ }
    throw e;
  }
}

// The last resort: an error nobody handled is reported, and the sites stay up.
let listening = false;
function unhandled(e: unknown) {
  console.error(`${stamp()}[supervisor] ${(e as Error)?.stack || e}`);
  if (!listening) process.exit(1); // it could not even start
}
process.on('uncaughtException', unhandled);
process.on('unhandledRejection', unhandled);

// ─── one daemon per project ──────────────────────────────────

fs.mkdirSync(LOG_DIR, { recursive: true });

/** Does a daemon answer on the socket? */
const answering = () => new Promise<boolean>((resolve) => {
  const s = net.createConnection(SOCKET_PATH);
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('error', () => resolve(false));
});

/**
 * The project's lock: an open exclusive transaction on an empty SQLite file.
 * The system drops it when this process ends, however it ends, so it is never
 * stale. Kept in a variable that lives as long as the process.
 */
let lock: Database | null = null;
function takeLock() {
  let db: Database | null = null;
  try {
    db = new Database(LOCK_PATH, { create: true });
    db.run('PRAGMA busy_timeout = 0');
    db.run('BEGIN EXCLUSIVE');
    lock = db;
    return true;
  } catch (e) {
    db?.close();
    if (String((e as { code?: string }).code).startsWith('SQLITE_BUSY')) return false;
    // No lock possible here (read-only or full disk): the socket alone decides.
    console.error(`${stamp()}[supervisor] no lock: ${(e as Error).message}`);
    return true;
  }
}

// Held by a daemon that starts (it will answer: leave) or that is ending (wait for it).
for (const until = Date.now() + 30_000; ;) {
  if (await answering()) process.exit(0);
  if (takeLock()) break;
  if (Date.now() > until) {
    console.error(`${stamp()}[supervisor] another supervisor holds ${LOCK_PATH} and does not answer`);
    process.exit(1);
  }
  await Bun.sleep(100);
}
/** Is process `pid` still running? (signal 0 only checks; no subprocess.) */
function isAlive(pid: number) {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

/**
 * Is `pid` the process we started then? PIDs are reused, and the core of
 * another Loopar install runs the same script: the start time tells them apart.
 */
function isOurs({ pid, script, startedAt }: { pid: number; script: string; startedAt: number }) {
  const ps = spawnSync('ps', ['-p', String(pid), '-o', 'lstart=', '-o', 'command='], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
  if (ps.status !== 0) return false;
  // "Tue Dec 22 08:15:31 2026 bun packages/loopar/bin/core.js"
  const m = /^\s*(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d{4})\s+(.*)$/s.exec(ps.stdout);
  return !!m && m[2].includes(script) && Math.abs(Date.parse(m[1]) - startedAt) < 10_000;
}

/**
 * Children of a daemon that died hard (SIGKILL, power loss on a laptop that
 * slept) may still run: a core that keeps the port would make every new one
 * fail. They were recorded; the ones still running are stopped.
 */
async function sweepLeftovers() {
  let recorded: Array<{ pid: number; script: string; startedAt: number }> = [];
  try { recorded = JSON.parse(fs.readFileSync(CHILDREN_PATH, 'utf8')); } catch { return; }
  await Promise.all(recorded.filter(isOurs).map(async ({ pid, script }) => {
    try {
      process.kill(pid, 'SIGTERM');
      const until = Date.now() + 10_000;
      while (Date.now() < until && isAlive(pid)) await Bun.sleep(100);
      if (isAlive(pid)) process.kill(pid, 'SIGKILL');
      console.warn(`${stamp()}[supervisor] stopped a leftover process ${pid} (${script})`);
    } catch { /* already gone */ }
  }));
  try { fs.unlinkSync(CHILDREN_PATH); } catch { /* gone */ }
}

const spawnedAt = new WeakMap<ChildProcess, number>();

function recordChildren() {
  const list = [];
  for (const m of procs.values()) {
    for (const child of [m.child, m.next, ...m.draining]) {
      if (alive(child)) list.push({ pid: child.pid, script: m.config.script, startedAt: spawnedAt.get(child) });
    }
  }
  try { writeAtomic(CHILDREN_PATH, JSON.stringify(list)); } catch { /* best effort */ }
}

// ─── log files ───────────────────────────────────────────────

function openStream(file: LogFile) {
  file.bytes = 0;
  try { file.bytes = fs.statSync(file.path).size; } catch { /* new file */ }
  const stream = fs.createWriteStream(file.path, { flags: 'a' });
  // A log that can't be written (full disk, no permission) is only a log.
  stream.on('error', (e: NodeJS.ErrnoException) => {
    file.reason = e.code || e.message;
    if (file.stream !== stream) return;
    file.stream = null;
    file.retryAt = Date.now() + LOG_RETRY_MS;
  });
  file.stream = stream;
}

function openLog(path: string): LogFile {
  const file: LogFile = { path, stream: null, bytes: 0, retryAt: 0, lost: 0, reason: '', closed: false };
  openStream(file);
  return file;
}

function closeLog(file: LogFile) {
  file.closed = true;
  file.stream?.end();
}

/** name.log → name.log.1 → … → name.log.ROTATE_KEEP (dropped), then a fresh file. */
function rotate(file: LogFile) {
  file.stream?.end();
  for (let i = ROTATE_KEEP - 1; i >= 1; i--) {
    try { fs.renameSync(`${file.path}.${i}`, `${file.path}.${i + 1}`); } catch { /* not there */ }
  }
  try { fs.renameSync(file.path, `${file.path}.1`); } catch { /* not there */ }
  openStream(file);
}

function writeLog(file: LogFile | undefined, text: string) {
  if (!file || file.closed) return;
  if (!file.stream && Date.now() >= file.retryAt) openStream(file);
  const { stream } = file;
  if (!stream || stream.writableLength > MAX_LOG_BUFFER) {
    if (stream) file.reason = 'slow disk';
    file.lost++;
    return;
  }
  if (file.lost) {
    const { lost } = file;
    file.lost = 0;
    stream.write(`${stamp()}[supervisor] ${lost} line(s) not written (${file.reason})\n`, (e) => { if (e) file.lost += lost; });
  }
  stream.write(text, (e) => { if (e) file.lost++; });
  file.bytes += Buffer.byteLength(text);
  if (file.bytes > ROTATE_BYTES) rotate(file);
}

function openLogs(name: string) {
  const { out, err } = logPaths(name);
  return { out: openLog(out), err: openLog(err) };
}

/** Copy a child stream into a log file, one stamp per line, and to the subscribers. */
function pipeLines(name: string, kind: 'out' | 'err', src: NodeJS.ReadableStream | null, dest: () => LogFile | undefined) {
  if (!src) return;
  let rest = '';
  src.setEncoding?.('utf8');
  src.on('data', (chunk: string) => {
    const parts = (rest + chunk).split('\n');
    rest = parts.pop() ?? '';
    if (rest.length > MAX_LINE) { parts.push(rest); rest = ''; }
    const at = Date.now();
    for (const line of parts) {
      writeLog(dest(), stamp() + line + '\n');
      publish({ event: 'log', name, stream: kind, line, at });
    }
  });
  src.on('end', () => {
    if (rest) writeLog(dest(), stamp() + rest + '\n');
    rest = '';
  });
}

/** "4s", "2m 05s", "3h 12m" — how long a process ran. */
function took(since: number | null) {
  const s = Math.max(0, Math.round((Date.now() - (since || Date.now())) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(s / 3600)}h ${String(Math.floor(s / 60) % 60).padStart(2, '0')}m`;
}

function note(m: Managed, text: string, stream: 'out' | 'err' = 'out') {
  const line = `[supervisor] ${text}`;
  writeLog(m.logs?.[stream], `${stamp()}${line}\n`);
  publish({ event: 'log', name: m.config.name, stream, line, at: Date.now() });
}

// ─── process lifecycle ───────────────────────────────────────

function info(m: Managed): ProcessInfo {
  const { out, err } = logPaths(m.config.name);
  return {
    name: m.config.name,
    status: m.status,
    pid: m.child?.pid ?? null,
    restarts: m.restarts,
    startedAt: m.startedAt,
    exitCode: m.exitCode,
    exitSignal: m.exitSignal,
    exitedAt: m.exitedAt,
    crashes: m.crashes,
    lastCrash: m.lastCrash,
    out,
    err,
    config: m.config,
  };
}

/** Every process with its CPU and memory (and those of the processes below it), and the daemon's. */
function stats(): SupervisorStats {
  const list = [...procs.values()];
  const roots = list.map((m) => (alive(m.child) ? m.child!.pid! : 0)).filter(Boolean);
  const trees = sampleTrees([process.pid, ...roots]);
  const self = trees.get(process.pid)?.[0];
  return {
    at: Date.now(),
    daemon: { pid: process.pid, startedAt: DAEMON_STARTED_AT, cpu: self?.cpu ?? null, rss: self?.rss ?? process.memoryUsage().rss },
    processes: list.map((m) => {
      const tree = (alive(m.child) && trees.get(m.child!.pid!)) || [];
      const known = tree.filter((n) => n.cpu !== null);
      return {
        ...info(m),
        cpu: known.length ? known.reduce((n, t) => n + (t.cpu || 0), 0) : null,
        rss: tree.reduce((n, t) => n + t.rss, 0),
        tree,
      };
    }),
  };
}

/**
 * Start a child for `m` and wait until it is online. With `overlap` it is
 * `m.next`: the current child keeps serving, and the caller hands over.
 */
async function launch(m: Managed, { overlap = false } = {}): Promise<Outcome> {
  const c = m.config;
  const { out, err } = logPaths(c.name);
  m.logs ??= openLogs(c.name);

  const env: Record<string, string> = { ...process.env } as Record<string, string>;
  for (const [k, v] of Object.entries(c.env || {})) env[k] = String(v);
  env.LOOPAR_PROCESS_NAME = c.name;
  env.LOOPAR_LOG_OUT = out;
  env.LOOPAR_LOG_ERR = err;

  if (!overlap) {
    m.status = 'launching';
    m.startedAt = Date.now();
    m.wasOnline = false;
    m.exitCode = null; m.exitSignal = null; m.exitedAt = null;
  }

  let child: ChildProcess;
  try {
    child = spawn(c.interpreter || process.execPath, [c.script, ...(c.args || [])], {
      cwd: c.cwd || process.cwd(),
      env,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
  } catch (e) {
    note(m, `failed to start: ${(e as Error).message}`, 'err');
    if (!overlap) onExit(m, null, SPAWN_FAILED, null);
    return 'died';
  }
  spawnedAt.set(child, Date.now());
  if (overlap) m.next = child; else m.child = child;
  recordChildren();
  pipeLines(c.name, 'out', child.stdout, () => m.logs?.out);
  pipeLines(c.name, 'err', child.stderr, () => m.logs?.err);
  if (child.pid) note(m, `started (pid ${child.pid})${overlap ? ' — the current process serves until it is ready' : ''}`);

  return new Promise<Outcome>((resolve) => {
    let settled = false;
    const settle = (outcome: Outcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (m.interrupt === interrupt) m.interrupt = null;
      if (!overlap && m.child === child && (outcome === 'ready' || outcome === 'timeout')) {
        m.status = 'online';
        m.wasOnline = true;
      }
      resolve(outcome);
    };
    const interrupt = () => settle('interrupted');
    m.interrupt = interrupt;
    const wait = c.waitReady ? (c.listenTimeout ?? 60000) : 0;
    const timer = setTimeout(() => {
      if (!c.waitReady) return settle('ready');
      if (!overlap) note(m, `no 'ready' after ${wait} ms — treated as online`);
      settle('timeout');
    }, wait);

    child.on('message', (msg: any) => {
      if (msg === 'ready') return settle('ready');
      publish({ event: 'message', name: c.name, data: msg });
    });
    let gone = false;
    const ended = (code: number | null, signal: string | null) => {
      if (gone) return;
      gone = true;
      settle('died');
      onExit(m, child, code, signal);
    };
    child.on('error', (e) => {
      if (child.pid) return note(m, `error: ${e.message}`, 'err'); // a message or a signal it could not get
      note(m, `failed to start: ${e.message}`, 'err');
      ended(SPAWN_FAILED, null); // it never ran: there is no 'exit'
    });
    child.on('exit', ended);
  });
}

function onExit(m: Managed, child: ChildProcess | null, code: number | null, signal: string | null) {
  const how = signal || `code ${code}`;
  if (child && m.draining.delete(child)) {
    recordChildren();
    note(m, `previous process exited (${how})`);
    return;
  }
  if (child && child === m.next) {
    m.next = null;
    recordChildren();
    note(m, `the new process exited (${how})`, 'err');
    return;
  }
  if (m.child !== child && child) return; // already replaced
  m.child = null;
  m.exitCode = code;
  m.exitSignal = signal;
  m.exitedAt = Date.now();
  recordChildren();

  // How it ended, in words: asked to stop, finished (code 0), or exited with an error.
  const ran = took(m.startedAt);
  if (m.status === 'stopping') note(m, `stopped after ${ran}`);
  else if (!signal && code === 0) note(m, `finished in ${ran}`);
  else note(m, `exited (${how}) after ${ran}`, 'err');
  if (m.status === 'stopping' || m.status === 'stopped') {
    m.status = 'stopped';
    return;
  }
  if (m.config.autorestart === false) {
    m.status = code || signal ? 'errored' : 'stopped';
    return;
  }
  // Nobody asked for this exit: a crash.
  m.crashes++;
  m.lastCrash = { at: Date.now(), code, signal };
  // Its successor is already on its way (a reload): that one takes over, or reload() starts another.
  if (m.next) { m.status = 'launching'; return; }
  scheduleRestart(m);
}

/** Start a crashed process again, later each time while it keeps failing to stay up. */
function scheduleRestart(m: Managed) {
  // A boot can take long: what counts is whether it got online, not only how long it lived.
  const quick = !m.wasOnline || Date.now() - (m.startedAt || 0) < QUICK_CRASH_MS;
  m.quickCrashes = quick ? m.quickCrashes + 1 : 0;
  if (m.quickCrashes >= MAX_QUICK_CRASHES) {
    m.status = 'errored';
    note(m, `crashed ${MAX_QUICK_CRASHES} times in a row while starting — giving up`, 'err');
    return;
  }
  m.status = 'launching';
  const { name } = m.config;
  m.restartTimer = setTimeout(() => {
    m.restartTimer = null;
    enqueue(name, async () => {
      if (procs.get(name) !== m || m.status !== 'launching' || m.child || m.restartTimer) return;
      m.restarts++;
      await launch(m);
    }).catch(() => { /* a newer command took over */ });
  }, Math.min(250 * 2 ** m.quickCrashes, 15000));
}

/** SIGINT (the child drains), then SIGKILL after killTimeout. Resolves once it is gone. */
function stopChild(m: Managed, child: ChildProcess | null): Promise<void> {
  if (!alive(child)) return Promise.resolve();
  return new Promise((resolve) => {
    const kill = setTimeout(() => {
      note(m, `pid ${child.pid} did not exit within ${m.config.killTimeout ?? 10000} ms — SIGKILL`, 'err');
      child.kill('SIGKILL');
    }, m.config.killTimeout ?? 10000);
    child.once('exit', () => { clearTimeout(kill); resolve(); });
    child.kill('SIGINT');
  });
}

// ─── one command at a time per process ───────────────────────
//
// Two commands on the same process never run at once: a restart from the TUI
// and the one a build asks for would each start a child, and one of them would
// be nobody's. They queue; and a command that decides anew what should run
// (restart, reload, stop, delete) doesn't wait for a child that is still
// starting: it interrupts it, and what was asked before is answered with the
// newer command's result.

const queues = new Map<string, Promise<unknown>>();
let sequence = 0;
/** The newest command of each process that overrides the older ones. */
const newest = new Map<string, { seq: number; stops: boolean; done: Promise<unknown> }>();

class Superseded extends Error {
  by: { stops: boolean; done: Promise<unknown> };
  constructor(by: { stops: boolean; done: Promise<unknown> }) {
    super('stopped before it was ready');
    this.by = by;
  }
}

/** Run `fn` after the commands `name` already has. */
function enqueue<T>(name: string, fn: (check: () => void) => Promise<T>, { overrides = false, stops = false } = {}): Promise<T> {
  const seq = ++sequence;
  const check = () => {
    const by = newest.get(name);
    if (by && by.seq > seq) throw new Superseded(by);
  };
  const run = async () => { if (!stops) check(); return fn(check); };
  const done = (queues.get(name) ?? Promise.resolve()).then(run, run);
  queues.set(name, done);
  done.catch(() => { /* its caller handles it */ }).then(() => { if (queues.get(name) === done) queues.delete(name); });
  if (overrides) {
    newest.set(name, { seq, stops, done });
    procs.get(name)?.interrupt?.();
  }
  return done;
}

/** A command's result; if a newer one took over, that one's. */
async function answer(done: Promise<unknown>): Promise<unknown> {
  try { return await done; }
  catch (e) {
    if (e instanceof Superseded && !e.by.stops) return answer(e.by.done);
    throw e;
  }
}

/** Launch, and fail when the child does not get online. */
async function bringUp(m: Managed, check: () => void) {
  const outcome = await launch(m);
  if (outcome === 'interrupted') check();
  if (outcome === 'died') {
    const again = m.status === 'launching' ? ' — the supervisor keeps trying' : '';
    throw new Error(`"${m.config.name}" exited while starting (${m.exitSignal || `code ${m.exitCode}`})${again}; its logs show why`);
  }
  return info(m);
}

async function halt(m: Managed): Promise<void> {
  if (m.restartTimer) { clearTimeout(m.restartTimer); m.restartTimer = null; }
  m.status = 'stopping';
  await Promise.all([m.child, m.next, ...m.draining].map((child) => stopChild(m, child)));
  m.child = null;
  m.next = null;
  m.status = 'stopped';
  recordChildren();
}

function managed(config: ProcessConfig): Managed {
  let m = procs.get(config.name);
  if (!m) {
    m = {
      config, child: null, next: null, draining: new Set(), status: 'stopped', restarts: 0, quickCrashes: 0,
      startedAt: null, wasOnline: false, restartTimer: null, interrupt: null, logs: null,
      exitCode: null, exitSignal: null, exitedAt: null, crashes: 0, lastCrash: null,
    };
    procs.set(config.name, m);
  }
  return m;
}

const start = (config: ProcessConfig) => enqueue(config.name, async (check) => {
  const m = managed(config);
  if (alive(m.child)) return info(m);
  // Waiting to be started again after a crash: don't wait, start it now.
  if (m.restartTimer) { clearTimeout(m.restartTimer); m.restartTimer = null; }
  m.config = config;
  m.quickCrashes = 0;
  return bringUp(m, check);
});

async function restartNow(name: string, config: ProcessConfig | undefined, check: () => void) {
  const known = procs.get(name) ?? (config && managed(config));
  if (!known) throw new Error(`process "${name}" not found`);
  const existed = known.startedAt !== null;
  await halt(known);
  if (config) known.config = config;
  if (existed) known.restarts++;
  known.quickCrashes = 0;
  check();
  return bringUp(known, check);
}

/** Stop, then start again (a brief gap). */
const restart = (name: string, config?: ProcessConfig) =>
  enqueue(name, (check) => restartNow(name, config, check), { overrides: true });

/**
 * Restart without a gap when both processes allow it (overlapReload): the new
 * one starts beside the old one, which only drains once the new one is ready.
 * If the new one fails, or isn't ready in time, the old one keeps serving.
 * Otherwise a restart.
 */
const reload = (name: string, config?: ProcessConfig) => enqueue(name, async (check) => {
  const m = procs.get(name);
  const next = config ?? m?.config;
  // The one that serves has to share its port too: a core in development doesn't, so going to production is a restart.
  if (!m || !next?.overlapReload || !m.config.overlapReload || m.status !== 'online' || !alive(m.child)) return restartNow(name, config, check);

  const before = m.config;
  m.config = next;
  const outcome = await launch(m, { overlap: true });
  const successor = m.next;
  if (outcome !== 'ready' || !alive(successor)) {
    m.config = before;
    if (outcome === 'timeout') note(m, `the new process was not ready after ${next.listenTimeout ?? 60000} ms — stopping it`, 'err');
    await stopChild(m, successor);
    m.next = null;
    recordChildren();
    if (alive(m.child)) {
      check(); // interrupted: the newer command decides
      note(m, 'the current process keeps serving', 'err');
      throw new Error(`the new process ${outcome === 'timeout' ? 'was not ready in time' : 'did not start'} — the previous one keeps serving; the logs show why`);
    }
    // The old one died meanwhile: nothing serves, so it is a crash like any other.
    if ((m.status as ProcessStatus) === 'launching' && !m.restartTimer) scheduleRestart(m);
    check();
    throw new Error('the new process did not start and the previous one exited — the supervisor keeps trying; the logs show why');
  }

  const previous = m.child;
  m.child = successor;
  m.next = null;
  m.status = 'online';
  m.wasOnline = true;
  m.startedAt = spawnedAt.get(successor) ?? Date.now();
  m.exitCode = null; m.exitSignal = null; m.exitedAt = null;
  m.restarts++;
  m.quickCrashes = 0;
  if (alive(previous)) {
    m.draining.add(previous);
    note(m, `reloaded — draining the previous process (pid ${previous.pid})`);
    void stopChild(m, previous); // it drains on its own: a crash of the new one is not left waiting for it
  }
  recordChildren();
  return info(m);
}, { overrides: true });

const stop = (name: string) => enqueue(name, async () => {
  const m = procs.get(name);
  if (!m) return null;
  await halt(m);
  return info(m);
}, { overrides: true, stops: true });

const remove = (name: string) => enqueue(name, async () => {
  const m = procs.get(name);
  if (!m) return false;
  await halt(m);
  if (m.logs) { closeLog(m.logs.out); closeLog(m.logs.err); }
  procs.delete(name);
  return true;
}, { overrides: true, stops: true });

function save() {
  // One-shot jobs (autorestart: false, e.g. a build) are not brought back at boot.
  const list = [...procs.values()]
    .filter((m) => (m.status === 'online' || m.status === 'launching') && m.config.autorestart !== false)
    .map((m) => m.config);
  writeAtomic(DUMP_PATH, JSON.stringify(list, null, 2) + '\n');
  return list.map((c) => c.name);
}

async function resurrect() {
  let list: ProcessConfig[] = [];
  try { list = JSON.parse(fs.readFileSync(DUMP_PATH, 'utf8')); }
  catch (e) {
    console.error(`${stamp()}[supervisor] nothing to bring back: ${(e as Error).message} — start the core and run \`bun loopar supervisor install\``);
    return;
  }
  await Promise.all(list.map(async (saved) => {
    try { await answer(start(await currentConfig(saved))); }
    catch (e) { console.error(`${stamp()}[supervisor] ${saved.name}: ${(e as Error).message}`); }
  }));
}

/** The core follows config/core.json as it is now, not as it was when it was saved. */
async function currentConfig(saved: ProcessConfig): Promise<ProcessConfig> {
  try {
    const { CORE_PROCESS_NAME, coreConfig } = await import('../process-manager.ts');
    return saved.name === CORE_PROCESS_NAME ? coreConfig() : saved;
  } catch (e) {
    console.error(`${stamp()}[supervisor] using the saved configuration of ${saved.name}: ${(e as Error).message}`);
    return saved;
  }
}

let shuttingDown = false;
async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  await Promise.allSettled([...procs.keys()].map((name) => stop(name)));
  try { server.close(); } catch { /* closed */ }
  try { fs.unlinkSync(SOCKET_PATH); } catch { /* gone */ }
  try { fs.unlinkSync(PID_PATH); } catch { /* gone */ }
  try { fs.unlinkSync(CHILDREN_PATH); } catch { /* gone */ }
  process.exit(code);
}

// ─── control socket ──────────────────────────────────────────

function send(socket: net.Socket, payload: unknown) {
  if (!socket.destroyed) socket.write(JSON.stringify(payload) + '\n');
}

/** An event for every subscriber. One that stopped reading (a suspended terminal) is let go: it can connect again. */
function publish(event: unknown) {
  if (!subscribers.size) return;
  const line = JSON.stringify(event) + '\n';
  for (const s of subscribers) {
    if (s.destroyed || s.writableLength > MAX_SUBSCRIBER_BUFFER) {
      subscribers.delete(s);
      s.destroy();
    } else s.write(line);
  }
}

/** Commands that change what runs: they wait for the leftovers to be gone, and end with the daemon. */
const CHANGES = new Set(['start', 'restart', 'reload', 'stop', 'delete']);

async function handle(socket: net.Socket, req: any) {
  const { id, cmd } = req;
  const reply = (result: unknown) => send(socket, { id, ok: true, result });
  try {
    if (CHANGES.has(cmd)) await swept;
    if (shuttingDown && cmd !== 'ping' && cmd !== 'kill') {
      throw Object.assign(new Error('the supervisor is shutting down'), { code: SHUTTING_DOWN });
    }
    switch (cmd) {
      case 'ping': return reply({ pid: process.pid, cwd: process.cwd() });
      case 'list': return reply([...procs.values()].map(info));
      case 'stats': return reply(stats());
      case 'describe': { const m = procs.get(req.name); return reply(m ? info(m) : null); }
      case 'start': return reply(await answer(start(req.config)));
      case 'restart': return reply(await answer(restart(req.name, req.config)));
      case 'reload': return reply(await answer(reload(req.name, req.config)));
      case 'stop': return reply(await stop(req.name));
      case 'delete': return reply(await remove(req.name));
      case 'send': {
        const m = procs.get(req.name);
        if (!m?.child?.connected) throw new Error(`process "${req.name}" is not running`);
        m.child.send(req.data);
        return reply(true);
      }
      case 'subscribe': subscribers.add(socket); return reply(true);
      case 'save': return reply(save());
      // `restart`: a boot service brings a new daemon (exit code ≠ 0), which its unit does not do after a plain kill.
      case 'kill': {
        const revived = !!req.restart && AS_SERVICE;
        reply({ pid: process.pid, revived });
        setTimeout(() => shutdown(revived ? SERVICE_RESTART_CODE : 0), 10);
        return;
      }
      default: throw new Error(`unknown command "${cmd}"`);
    }
  } catch (e) {
    send(socket, { id, ok: false, error: (e as Error).message, code: (e as { code?: string }).code });
  }
}

try { fs.unlinkSync(SOCKET_PATH); } catch { /* none */ }
const swept = sweepLeftovers();

const server = net.createServer((socket) => {
  let buf = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    buf += chunk;
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      let req: any;
      try { req = JSON.parse(line); } catch { continue; }
      handle(socket, req);
    }
  });
  socket.on('close', () => subscribers.delete(socket));
  socket.on('error', () => subscribers.delete(socket));
});

server.on('error', (e) => {
  console.error(`${stamp()}[supervisor] can't listen on ${SOCKET_PATH}: ${e.message}`);
  if (!listening) process.exit(1);
});
server.listen(SOCKET_PATH, async () => {
  listening = true;
  try { fs.writeFileSync(PID_PATH, String(process.pid)); } catch { /* informative only */ }
  try { noteInstance(process.cwd()); } catch { /* Studio can be told by hand */ }
  await swept;
  if (AS_SERVICE && !shuttingDown) await resurrect();
});

process.on('SIGTERM', () => shutdown(0));
process.on('SIGINT', () => shutdown(0));
process.on('SIGHUP', () => { /* the terminal that started us closed: keep running */ });
