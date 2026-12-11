/**
 * Loopar supervisor daemon — see protocol.ts.
 *
 *   bun packages/loopar/bin/supervisor/daemon.ts               detached (started by the CLI/TUI on demand)
 *   bun packages/loopar/bin/supervisor/daemon.ts --resurrect   also start the processes saved with `save`
 *                                                              (what the boot service runs, see `startup`)
 */
import fs from 'node:fs';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import {
  STATE_DIR, SOCKET_PATH, PID_PATH, DUMP_PATH, LOG_DIR,
  logPaths, stamp,
  type ProcessConfig, type ProcessInfo, type ProcessStatus,
} from './protocol.ts';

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
  streams: { out: fs.WriteStream; err: fs.WriteStream } | null;
}

const procs = new Map<string, Managed>();
const subscribers = new Set<net.Socket>();

const QUICK_CRASH_MS = 5000;
const MAX_QUICK_CRASHES = 15;

fs.mkdirSync(LOG_DIR, { recursive: true });

// ─── log files ───────────────────────────────────────────────

function openStreams(name: string) {
  const { out, err } = logPaths(name);
  return {
    out: fs.createWriteStream(out, { flags: 'a' }),
    err: fs.createWriteStream(err, { flags: 'a' }),
  };
}

/** Copy a child stream into a log file, one stamp per line, and to the subscribers. */
function pipeLines(name: string, kind: 'out' | 'err', src: NodeJS.ReadableStream | null, dest: () => fs.WriteStream | undefined) {
  if (!src) return;
  let rest = '';
  src.setEncoding?.('utf8');
  src.on('data', (chunk: string) => {
    const parts = (rest + chunk).split('\n');
    rest = parts.pop() ?? '';
    const file = dest();
    const at = Date.now();
    for (const line of parts) {
      file?.write(stamp() + line + '\n');
      for (const s of subscribers) send(s, { event: 'log', name, stream: kind, line, at });
    }
  });
  src.on('end', () => {
    if (rest) dest()?.write(stamp() + rest + '\n');
    rest = '';
  });
}

function note(m: Managed, text: string, stream: 'out' | 'err' = 'out') {
  m.streams?.[stream].write(`${stamp()}[supervisor] ${text}\n`);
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
    out,
    err,
    config: m.config,
  };
}

function launch(m: Managed): Promise<boolean> {
  const c = m.config;
  const { out, err } = logPaths(c.name);
  m.streams ??= openStreams(c.name);
  m.status = 'launching';
  m.startedAt = Date.now();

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
  pipeLines(c.name, 'out', child.stdout, () => m.streams?.out);
  pipeLines(c.name, 'err', child.stderr, () => m.streams?.err);
  note(m, `started (pid ${child.pid})`);

  m.ready = new Promise<boolean>((resolve) => {
    let settled = false;
    const settle = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok && m.child === child && m.status === 'launching') m.status = 'online';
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
  if (m.child !== child) return; // an older child, already replaced
  m.child = null;
  const expected = m.status === 'stopping' && (signal === 'SIGINT' || code === 0);
  note(m, `exited (${signal || `code ${code}`})`, expected || (!signal && !code) ? 'out' : 'err');
  if (m.status === 'stopping' || m.status === 'stopped') {
    m.status = 'stopped';
    return;
  }
  if (m.config.autorestart === false) {
    m.status = code ? 'errored' : 'stopped';
    return;
  }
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

/** SIGINT, then SIGKILL after killTimeout. Resolves once the child is gone. */
function stop(m: Managed): Promise<void> {
  if (m.restartTimer) { clearTimeout(m.restartTimer); m.restartTimer = null; }
  const child = m.child;
  m.status = 'stopping';
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    m.status = 'stopped';
    m.child = null;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const kill = setTimeout(() => {
      note(m, `did not exit within ${m.config.killTimeout ?? 10000} ms — SIGKILL`, 'err');
      child.kill('SIGKILL');
    }, m.config.killTimeout ?? 10000);
    child.once('exit', () => { clearTimeout(kill); resolve(); });
    child.kill('SIGINT');
  });
}

async function start(config: ProcessConfig): Promise<ProcessInfo> {
  let m = procs.get(config.name);
  if (m && (m.status === 'online' || m.status === 'launching')) return info(m);
  if (!m) {
    m = { config, child: null, status: 'stopped', restarts: 0, quickCrashes: 0, startedAt: null, restartTimer: null, ready: null, streams: null };
    procs.set(config.name, m);
  }
  m.config = config;
  m.quickCrashes = 0;
  await launch(m);
  return info(m);
}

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

async function remove(name: string) {
  const m = procs.get(name);
  if (!m) return false;
  await stop(m);
  m.streams?.out.end();
  m.streams?.err.end();
  procs.delete(name);
  return true;
}

function save() {
  const list = [...procs.values()]
    .filter((m) => m.status === 'online' || m.status === 'launching')
    .map((m) => m.config);
  fs.writeFileSync(DUMP_PATH, JSON.stringify(list, null, 2) + '\n');
  return list.map((c) => c.name);
}

async function resurrect() {
  let list: ProcessConfig[] = [];
  try { list = JSON.parse(fs.readFileSync(DUMP_PATH, 'utf8')); } catch { return; }
  for (const c of list) await start(c).catch(() => {});
}

async function shutdown(code = 0) {
  await Promise.all([...procs.values()].map((m) => stop(m)));
  try { server.close(); } catch { /* closed */ }
  try { fs.unlinkSync(SOCKET_PATH); } catch { /* gone */ }
  try { fs.unlinkSync(PID_PATH); } catch { /* gone */ }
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
      case 'describe': { const m = procs.get(req.name); return reply(m ? info(m) : null); }
      case 'start': return reply(await start(req.config));
      case 'restart': return reply(await restart(req.name, req.config));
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
