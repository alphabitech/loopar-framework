/**
 * Client for the Loopar supervisor daemon (see protocol.ts). Starts the
 * daemon on demand: the first command after a reboot (or `kill`) brings it up.
 */
import fs from 'node:fs';
import net from 'node:net';
import { spawn } from 'node:child_process';
import {
  STATE_DIR, SOCKET_PATH, DAEMON_SCRIPT, SHUTTING_DOWN,
  type ProcessConfig, type ProcessInfo, type SupervisorStats,
} from './protocol.ts';
import { startInstalledService } from './service.ts';

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void };

export interface SupervisorConnection {
  request<T = any>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  /** Messages the managed processes send (process.send) — after subscribe. */
  onMessage(handler: (name: string, data: any) => void): void;
  /** Every stdout/stderr line of the managed processes — after subscribe. */
  onLog(handler: (name: string, stream: 'out' | 'err', line: string, at: number) => void): void;
  onClose(handler: () => void): void;
  close(): void;
}

function connectOnce(): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const s = net.createConnection(SOCKET_PATH);
    s.once('connect', () => resolve(s));
    s.once('error', reject);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Is a daemon listening for this project? */
export async function daemonRunning(): Promise<boolean> {
  try { (await connectOnce()).destroy(); return true; } catch { return false; }
}

/** Through its boot service when it has one, so it stays the service's; otherwise on its own. */
async function startDaemon() {
  if (await startInstalledService()) return;
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const child = spawn(process.execPath, [DAEMON_SCRIPT], {
    cwd: process.cwd(),
    detached: true,
    stdio: 'ignore',
    env: process.env,
  });
  child.unref();
}

export async function connect({ autostart = true } = {}): Promise<SupervisorConnection> {
  let socket: net.Socket;
  try {
    socket = await connectOnce();
  } catch (e) {
    if (!autostart) throw Object.assign(new Error('the supervisor is not running'), { code: 'SUPERVISOR_DOWN' });
    await startDaemon();
    let last = e;
    for (let i = 0; i < 150; i++) {
      await sleep(100);
      try { socket = await connectOnce(); last = null; break; } catch (err) { last = err; }
    }
    if (last) throw new Error(`could not start the supervisor: ${(last as Error).message}`);
  }

  const pending = new Map<number, Pending>();
  const handlers: Array<(name: string, data: any) => void> = [];
  const logHandlers: Array<(name: string, stream: 'out' | 'err', line: string, at: number) => void> = [];
  const closeHandlers: Array<() => void> = [];
  let seq = 0;
  let buf = '';
  socket!.setEncoding('utf8');
  socket!.on('data', (chunk: string) => {
    buf += chunk;
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      let msg: any;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.event === 'message') { for (const h of handlers) h(msg.name, msg.data); continue; }
      if (msg.event === 'log') { for (const h of logHandlers) h(msg.name, msg.stream, msg.line, msg.at); continue; }
      const p = pending.get(msg.id);
      if (!p) continue;
      pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.result);
      else p.reject(Object.assign(new Error(msg.error), msg.code ? { code: msg.code } : {}));
    }
  });
  const fail = (e: Error) => { for (const p of pending.values()) p.reject(e); pending.clear(); };
  socket!.on('error', fail);
  socket!.on('close', () => {
    fail(new Error('the supervisor closed the connection'));
    for (const h of closeHandlers) h();
  });

  return {
    request(cmd, args = {}) {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        socket.write(JSON.stringify({ id, cmd, ...args }) + '\n');
      });
    },
    onMessage(handler) { handlers.push(handler); },
    onLog(handler) { logHandlers.push(handler); },
    onClose(handler) { closeHandlers.push(handler); },
    close() { socket.end(); socket.destroy(); },
  };
}

async function once<T>(cmd: string, args: Record<string, unknown>, autostart: boolean): Promise<T> {
  const c = await connect({ autostart });
  try { return await c.request<T>(cmd, args); }
  finally { c.close(); }
}

/** Wait until the daemon `pid` no longer answers (a new one may). */
async function gone(pid: number | undefined, timeoutMs: number) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const now = await once<{ pid: number }>('ping', {}, false).catch(() => null);
    if (!now || (pid && now.pid !== pid)) return true;
    await sleep(200);
  }
  return false;
}

/** One command on a short-lived connection. Sent to a daemon that is ending, it waits for the next one. */
export async function command<T = any>(cmd: string, args: Record<string, unknown> = {}, { autostart = true } = {}): Promise<T> {
  try { return await once<T>(cmd, args, autostart); }
  catch (e) {
    if (!autostart || (e as { code?: string }).code !== SHUTTING_DOWN) throw e;
    await gone(undefined, 30_000);
    return once<T>(cmd, args, autostart);
  }
}

export const listProcesses = () => command<ProcessInfo[]>('list', {}, { autostart: false }).catch(() => [] as ProcessInfo[]);
export const describeProcess = (name: string) => command<ProcessInfo | null>('describe', { name }, { autostart: false }).catch(() => null);
export const startProcess = (config: ProcessConfig) => command<ProcessInfo>('start', { config });
export const restartProcess = (name: string, config?: ProcessConfig) => command<ProcessInfo>('restart', { name, config });
export const reloadProcess = (name: string, config?: ProcessConfig) => command<ProcessInfo>('reload', { name, config });
export const stopProcess = (name: string) => command<ProcessInfo | null>('stop', { name }, { autostart: false }).catch(() => null);
export const deleteProcess = (name: string) => command<boolean>('delete', { name }, { autostart: false }).catch(() => false);
/** CPU and memory of every process (and the daemon); null when the supervisor is not running. */
export const processStats = () => command<SupervisorStats>('stats', {}, { autostart: false }).catch(() => null);
export const saveProcesses = () => command<string[]>('save');
/**
 * Stop every process and the daemon; resolves once it is gone (its processes
 * drained). With `restart`, a daemon run by the boot service is brought back
 * by it (so it stays the service's), and this waits for the new one.
 */
export async function killDaemon({ timeoutMs = 20000, restart = false } = {}): Promise<boolean> {
  const asked = await command<{ pid?: number; revived?: boolean }>('kill', { restart }, { autostart: false }).catch(() => null);
  if (!asked) return false;
  await gone(asked.pid, timeoutMs);
  if (asked.revived) {
    // launchd waits up to 10 s between two starts. If it never comes, the next command starts one.
    const until = Date.now() + 20_000;
    while (Date.now() < until && !(await daemonRunning())) await sleep(200);
  }
  return true;
}
