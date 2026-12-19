/**
 * Loopar supervisor daemon — see protocol.ts.
 *
 *   bun packages/loopar/bin/supervisor/daemon.ts               detached (started by the CLI/TUI on demand)
 *   bun packages/loopar/bin/supervisor/daemon.ts --resurrect   also start the processes saved with `save`
 *                                                              (what the boot service runs, see `startup`)
 */
import fs from 'node:fs';
import net from 'node:net';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
  STATE_DIR, SOCKET_PATH, PID_PATH, DUMP_PATH, CHILDREN_PATH, LOG_DIR,
  ROTATE_BYTES, ROTATE_KEEP,
  logPaths, stamp,
  type ProcessConfig, type ProcessInfo, type ProcessStatus, type SupervisorStats,
} from './protocol.ts';
import { sampleTrees } from './stats.ts';

/** A log file being written, rotated when it grows past ROTATE_BYTES. */
interface LogFile {
  path: string;
  stream: fs.WriteStream;
  bytes: number;
}

interface Managed {
  config: ProcessConfig;
  child: ChildProcess | null;
  status: ProcessStatus;
  restarts: number;
  /** Consecutive crashes that happened soon after start. */
  quickCrashes: number;
  startedAt: number | null;
  restartTimer: ReturnType<typeof setTimeout> | null;
  /** Resolves when the current child is online (or failed to get there). */
  ready: Promise<boolean> | null;
  logs: { out: LogFile; err: LogFile } | null;
  /** The child still serving while an overlap reload brings up its successor. */
  previous: ChildProcess | null;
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
const MAX_QUICK_CRASHES = 15;

const alive = (child: ChildProcess | null) => !!child && child.exitCode === null && child.signalCode === null;

// ─── one daemon per project ──────────────────────────────────

fs.mkdirSync(LOG_DIR, { recursive: true });

/** Another daemon already answers on the socket: this one is not needed. */
const another = await new Promise<boolean>((resolve) => {
  const s = net.createConnection(SOCKET_PATH);
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('error', () => resolve(false));
});
if (another) process.exit(0);

/**
 * Children of a daemon that died hard (SIGKILL, power loss on a laptop that
 * slept) may still run: a core that keeps the port would make every new one
 * fail. Their PIDs were recorded; whatever still runs our script is stopped.
 */
/** Is process `pid` still running? (signal 0 only checks; no subprocess.) */
function isAlive(pid: number) {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

function sweepLeftovers() {
  let recorded: Array<{ pid: number; script: string }> = [];
  try { recorded = JSON.parse(fs.readFileSync(CHILDREN_PATH, 'utf8')); } catch { return; }
  for (const { pid, script } of recorded) {
    const ps = spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' });
    if (ps.status !== 0 || !ps.stdout.includes(script)) continue;
    try {
      process.kill(pid, 'SIGTERM');
      const until = Date.now() + 5000;
      while (Date.now() < until && isAlive(pid)) Bun.sleepSync(100);
      if (isAlive(pid)) process.kill(pid, 'SIGKILL');
      console.warn(`${stamp()}[supervisor] stopped a leftover process ${pid} (${script})`);
    } catch { /* already gone */ }
  }
  try { fs.unlinkSync(CHILDREN_PATH); } catch { /* gone */ }
}

function recordChildren() {
  const list = [];
  for (const m of procs.values()) {
    for (const child of [m.child, m.previous]) {
      if (alive(child) && child!.pid) list.push({ pid: child!.pid, script: m.config.script });
    }
  }
  try { fs.writeFileSync(CHILDREN_PATH, JSON.stringify(list)); } catch { /* best effort */ }
}

// ─── log files ───────────────────────────────────────────────

function openLog(path: string): LogFile {
  let bytes = 0;
  try { bytes = fs.statSync(path).size; } catch { /* new file */ }
  return { path, stream: fs.createWriteStream(path, { flags: 'a' }), bytes };
}

/** name.log → name.log.1 → … → name.log.ROTATE_KEEP (dropped), then a fresh file. */
function rotate(file: LogFile) {
  file.stream.end();
  for (let i = ROTATE_KEEP - 1; i >= 1; i--) {
    try { fs.renameSync(`${file.path}.${i}`, `${file.path}.${i + 1}`); } catch { /* not there */ }
  }
  try { fs.renameSync(file.path, `${file.path}.1`); } catch { /* not there */ }
  file.stream = fs.createWriteStream(file.path, { flags: 'a' });
  file.bytes = 0;
}

function writeLog(file: LogFile | undefined, text: string) {
  if (!file) return;
  file.stream.write(text);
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
    const at = Date.now();
    for (const line of parts) {
      writeLog(dest(), stamp() + line + '\n');
      for (const s of subscribers) send(s, { event: 'log', name, stream: kind, line, at });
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
  for (const s of subscribers) send(s, { event: 'log', name: m.config.name, stream, line, at: Date.now() });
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

/** Start a child for `m`. With `overlap`, the current child keeps serving until the new one is ready. */
function launch(m: Managed, { overlap = false } = {}): Promise<boolean> {
  const c = m.config;
  const { out, err } = logPaths(c.name);
  m.logs ??= openLogs(c.name);
  if (overlap) {
    m.previous = m.child;
  } else {
    m.status = 'launching';
  }
  m.startedAt = Date.now();
  if (!overlap) { m.exitCode = null; m.exitSignal = null; m.exitedAt = null; }

  const env: Record<string, string> = { ...process.env } as Record<string, string>;
  for (const [k, v] of Object.entries(c.env || {})) env[k] = String(v);
  env.LOOPAR_PROCESS_NAME = c.name;
  env.LOOPAR_LOG_OUT = out;
  env.LOOPAR_LOG_ERR = err;

  const child = spawn(c.interpreter || process.execPath, [c.script, ...(c.args || [])], {
    cwd: c.cwd || process.cwd(),
    env,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  m.child = child;
  recordChildren();
  pipeLines(c.name, 'out', child.stdout, () => m.logs?.out);
  pipeLines(c.name, 'err', child.stderr, () => m.logs?.err);
  note(m, `started (pid ${child.pid})${overlap ? ' — the previous process serves until it is ready' : ''}`);

  m.ready = new Promise<boolean>((resolve) => {
    let settled = false;
    const settle = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok && m.child === child) m.status = 'online';
      resolve(ok);
    };
    const timer = setTimeout(() => {
      if (c.waitReady) note(m, `no 'ready' after ${c.listenTimeout ?? 60000} ms — treated as online`);
      settle(true);
    }, c.waitReady ? (c.listenTimeout ?? 60000) : 0);

    child.on('message', (msg: any) => {
      if (msg === 'ready') return settle(true);
      for (const s of subscribers) send(s, { event: 'message', name: c.name, data: msg });
    });
    child.on('error', (e) => {
      note(m, `failed to start: ${e.message}`, 'err');
      settle(false);
    });
    child.on('exit', (code, signal) => {
      settle(false);
      onExit(m, child, code, signal);
    });
  });
  return m.ready;
}

function onExit(m: Managed, child: ChildProcess, code: number | null, signal: string | null) {
  recordChildren();
  if (child === m.previous) {
    m.previous = null;
    note(m, `previous process exited (${signal || `code ${code}`})`);
    return;
  }
  if (m.child !== child) return; // an older child, already replaced
  m.child = null;
  m.exitCode = code;
  m.exitSignal = signal;
  m.exitedAt = Date.now();

  // The successor of an overlap reload died before taking over: the previous one keeps serving.
  if (m.previous && alive(m.previous)) {
    note(m, `the new process exited before it was ready (${signal || `code ${code}`}) — the previous one keeps serving`, 'err');
    m.child = m.previous;
    m.previous = null;
    m.status = 'online';
    recordChildren();
    return;
  }

  // How it ended, in words: asked to stop, finished (code 0), or exited with an error.
  const ran = took(m.startedAt);
  if (m.status === 'stopping') note(m, `stopped after ${ran}`);
  else if (!signal && code === 0) note(m, `finished in ${ran}`);
  else note(m, `exited (${signal || `code ${code}`}) after ${ran}`, 'err');
  if (m.status === 'stopping' || m.status === 'stopped') {
    m.status = 'stopped';
    return;
  }
  if (m.config.autorestart === false) {
    m.status = code ? 'errored' : 'stopped';
    return;
  }
  // Nobody asked for this exit: a crash.
  m.crashes++;
  m.lastCrash = { at: Date.now(), code, signal };
  const lived = Date.now() - (m.startedAt || 0);
  m.quickCrashes = lived < QUICK_CRASH_MS ? m.quickCrashes + 1 : 0;
  if (m.quickCrashes >= MAX_QUICK_CRASHES) {
    m.status = 'errored';
    note(m, `crashed ${MAX_QUICK_CRASHES} times in a row right after starting — giving up`, 'err');
    return;
  }
  m.status = 'launching';
  m.restarts++;
  const delay = Math.min(250 * 2 ** m.quickCrashes, 15000);
  m.restartTimer = setTimeout(() => {
    m.restartTimer = null;
    if (m.status === 'launching' && !m.child) launch(m);
  }, delay);
}

/** SIGINT (the child drains), then SIGKILL after killTimeout. Resolves once it is gone. */
function stopChild(m: Managed, child: ChildProcess | null): Promise<void> {
  if (!alive(child)) return Promise.resolve();
  return new Promise((resolve) => {
    const kill = setTimeout(() => {
      note(m, `pid ${child!.pid} did not exit within ${m.config.killTimeout ?? 10000} ms — SIGKILL`, 'err');
      child!.kill('SIGKILL');
    }, m.config.killTimeout ?? 10000);
    child!.once('exit', () => { clearTimeout(kill); resolve(); });
    child!.kill('SIGINT');
  });
}

async function stop(m: Managed): Promise<void> {
  if (m.restartTimer) { clearTimeout(m.restartTimer); m.restartTimer = null; }
  m.status = 'stopping';
  await Promise.all([stopChild(m, m.previous), stopChild(m, m.child)]);
  m.child = null;
  m.previous = null;
  m.status = 'stopped';
  recordChildren();
}

function managed(config: ProcessConfig): Managed {
  let m = procs.get(config.name);
  if (!m) {
    m = {
      config, child: null, status: 'stopped', restarts: 0, quickCrashes: 0, startedAt: null,
      restartTimer: null, ready: null, logs: null, previous: null, exitCode: null, exitSignal: null, exitedAt: null,
      crashes: 0, lastCrash: null,
    };
    procs.set(config.name, m);
  }
  return m;
}

async function start(config: ProcessConfig): Promise<ProcessInfo> {
  const m = managed(config);
  if (m.status === 'online' || m.status === 'launching') return info(m);
  m.config = config;
  m.quickCrashes = 0;
  await launch(m);
  return info(m);
}

/** Stop, then start again (a brief gap). */
async function restart(name: string, config?: ProcessConfig): Promise<ProcessInfo> {
  const m = procs.get(name);
  if (!m) {
    if (!config) throw new Error(`process "${name}" not found`);
    return start(config);
  }
  await stop(m);
  if (config) m.config = config;
  m.restarts++;
  m.quickCrashes = 0;
  await launch(m);
  return info(m);
}

/**
 * Restart without a gap when the process allows it (overlapReload): the new
 * one starts beside the old one, which only drains once the new one is ready.
 * If the new one fails, the old one keeps serving. Otherwise a restart.
 */
async function reload(name: string, config?: ProcessConfig): Promise<ProcessInfo> {
  const m = procs.get(name);
  const next = config ?? m?.config;
  if (!m || !next?.overlapReload || m.status !== 'online' || !alive(m.child)) return restart(name, config);

  m.config = next;
  m.restarts++;
  m.quickCrashes = 0;
  const previous = m.child;
  const ok = await launch(m, { overlap: true });
  if (!ok) {
    // The successor died (onExit handed the service back) or never spawned.
    if (m.child !== previous) { await stopChild(m, m.child); m.child = previous; }
    m.previous = null;
    m.status = 'online';
    recordChildren();
    throw new Error('the new process did not start — the previous one keeps serving');
  }
  note(m, `reloaded — draining the previous process${previous?.pid ? ` (pid ${previous.pid})` : ''}`);
  await stopChild(m, previous);
  m.previous = null;
  recordChildren();
  return info(m);
}

async function remove(name: string) {
  const m = procs.get(name);
  if (!m) return false;
  await stop(m);
  m.logs?.out.stream.end();
  m.logs?.err.stream.end();
  procs.delete(name);
  return true;
}

function save() {
  // One-shot jobs (autorestart: false, e.g. a build) are not brought back at boot.
  const list = [...procs.values()]
    .filter((m) => (m.status === 'online' || m.status === 'launching') && m.config.autorestart !== false)
    .map((m) => m.config);
  fs.writeFileSync(DUMP_PATH, JSON.stringify(list, null, 2) + '\n');
  return list.map((c) => c.name);
}

async function resurrect() {
  let list: ProcessConfig[] = [];
  try { list = JSON.parse(fs.readFileSync(DUMP_PATH, 'utf8')); } catch { return; }
  for (const c of list) await start(c).catch(() => {});
}

let shuttingDown = false;
async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  await Promise.all([...procs.values()].map((m) => stop(m)));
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

async function handle(socket: net.Socket, req: any) {
  const { id, cmd } = req;
  const reply = (result: unknown) => send(socket, { id, ok: true, result });
  try {
    switch (cmd) {
      case 'ping': return reply({ pid: process.pid, cwd: process.cwd() });
      case 'list': return reply([...procs.values()].map(info));
      case 'stats': return reply(stats());
      case 'describe': { const m = procs.get(req.name); return reply(m ? info(m) : null); }
      case 'start': return reply(await start(req.config));
      case 'restart': return reply(await restart(req.name, req.config));
      case 'reload': return reply(await reload(req.name, req.config));
      case 'stop': { const m = procs.get(req.name); if (m) await stop(m); return reply(m ? info(m) : null); }
      case 'delete': return reply(await remove(req.name));
      case 'send': {
        const m = procs.get(req.name);
        if (!m?.child?.connected) throw new Error(`process "${req.name}" is not running`);
        m.child.send(req.data);
        return reply(true);
      }
      case 'subscribe': subscribers.add(socket); return reply(true);
      case 'save': return reply(save());
      case 'kill': reply(true); setTimeout(() => shutdown(0), 10); return;
      default: throw new Error(`unknown command "${cmd}"`);
    }
  } catch (e) {
    send(socket, { id, ok: false, error: (e as Error).message });
  }
}

fs.mkdirSync(STATE_DIR, { recursive: true });
try { fs.unlinkSync(SOCKET_PATH); } catch { /* none */ }
sweepLeftovers();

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

server.listen(SOCKET_PATH, async () => {
  fs.writeFileSync(PID_PATH, String(process.pid));
  if (process.argv.includes('--resurrect')) await resurrect();
});

process.on('SIGTERM', () => shutdown(0));
process.on('SIGINT', () => shutdown(0));
process.on('SIGHUP', () => { /* the terminal that started us closed: keep running */ });
