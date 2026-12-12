/**
 * Process management for the CLI, the TUI (loopar-tui) and the build: pm2,
 * running on Bun. pm2 is a dependency of the project (never the global one)
 * and its daemon lives in <project>/.pm2 (pm2-home.ts), so two installs on one
 * machine never share a daemon. The daemon runs on the runtime that starts it:
 * Loopar's CLI and TUI run on Bun, so does pm2 — no Node involved.
 *
 * Single-core model: pm2 keeps ONE process running — the core (`loopar-core`),
 * which serves every tenant in-process — plus helpers such as build-watch.
 */
import './pm2-home.ts';
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import chalk from 'chalk';
import { corePort, coreEnv, coreEnvVars } from 'loopar/core/config/core-config';

export { corePort, coreEnv };

// pm2 reads PM2_HOME once, when its constants module is first evaluated. Bun
// evaluates a statically imported CommonJS package before the ESM imports listed
// above it run, so `import pm2 from 'pm2'` would bind ~/.pm2 no matter what
// pm2-home.ts sets. Requiring it here, in this module's body, runs after it.
const require = createRequire(import.meta.url);
const pm2 = require('pm2');

export const projectPath = process.cwd();
export const projectName = path.basename(projectPath);
export const CORE_PROCESS_NAME = 'loopar-core';
/** Every log line starts with this stamp (parsed by core/logging/tenant-log.ts STAMP_RE). */
export const LOG_DATE_FORMAT = 'YYYY-MM-DD HH:mm:ss.SSS';
/** pm2's own CLI, run by Bun (its file starts with `#!/usr/bin/env node`). */
export const PM2_BIN = path.join(projectPath, 'node_modules', 'pm2', 'bin', 'pm2');

/** What the CLI and the TUI need to know about a process. */
export interface ProcessInfo {
  name: string;
  status: string;
  pid: number | null;
  restarts: number;
  out: string | null;
  err: string | null;
}

/** A process to start: pm2's app config (name, script, args, cwd, env, autorestart…). */
export type ProcessConfig = Record<string, any> & { name: string; script: string };

// ─── pm2 client ───────────────────────────────────────────────

const call = <T = any>(fn: string, ...args: any[]) =>
  new Promise<T>((res, rej) => (pm2 as any)[fn](...args, (e: any, r: T) => (e ? rej(e) : res(r))));

/**
 * Start this project's pm2 daemon if it's down. pm2's client can spawn it, but
 * on Bun it deliberately keeps a reference to the daemon child (Client.js skips
 * unref() when IS_BUN), so the CLI that spawned it would never exit. We spawn
 * the same Daemon.js detached and unref'd, and wait until it accepts clients.
 */
async function ensureDaemon() {
  if (daemonRunning()) return;
  const home = process.env.PM2_HOME!;
  const logFile = path.join(home, 'pm2.log');
  const out = fs.openSync(logFile, 'a');
  const child = spawn(process.execPath, [path.join(path.dirname(require.resolve('pm2/package.json')), 'lib', 'Daemon.js')], {
    detached: true,
    cwd: projectPath,
    stdio: ['ignore', out, out],
    env: { SILENT: 'true', ...process.env, PM2_HOME: home },
  });
  child.unref();
  fs.closeSync(out);
  const rpc = path.join(home, 'rpc.sock');
  for (const until = Date.now() + 15000; Date.now() < until;) {
    if (daemonRunning() && fs.existsSync(rpc)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`pm2 daemon did not start (see ${logFile})`);
}

/** Connect, run, disconnect (the daemon keeps running). */
async function withPm2<T>(fn: () => Promise<T>): Promise<T> {
  await ensureDaemon();
  await call('connect');
  try { return await fn(); }
  finally { try { pm2.disconnect(); } catch { /* already gone */ } }
}

/** Is this project's pm2 daemon up? (never starts it) */
export function daemonRunning() {
  try {
    const pid = Number(fs.readFileSync(path.join(process.env.PM2_HOME!, 'pm2.pid'), 'utf8'));
    process.kill(pid, 0);
    return true;
  } catch { return false; }
}

const info = (p: any): ProcessInfo => ({
  name: p.name,
  status: p.pm2_env?.status || 'stopped',
  pid: p.pid || null,
  restarts: p.pm2_env?.restart_time || 0,
  out: p.pm2_env?.pm_out_log_path || null,
  err: p.pm2_env?.pm_err_log_path || null,
});

/** Every process pm2 knows about (any status). Empty when the daemon is down. */
export async function listProcesses(): Promise<ProcessInfo[]> {
  if (!daemonRunning()) return [];
  return withPm2(async () => (await call<any[]>('list')).map(info)).catch(() => []);
}

export async function describeProcess(name: string): Promise<ProcessInfo | null> {
  if (!daemonRunning()) return null;
  return withPm2(async () => {
    const d = await call<any[]>('describe', name);
    return d?.[0] ? info(d[0]) : null;
  }).catch(() => null);
}

/** Start an arbitrary process (helpers like build-watch). Scripts run on Bun. */
export async function startProcess(config: ProcessConfig) {
  try {
    await withPm2(() => call('start', { interpreter: process.execPath, log_date_format: LOG_DATE_FORMAT, ...config }));
    return true;
  } catch (e) {
    console.error(chalk.red(`❌ ${(e as Error).message || e}`));
    return false;
  }
}

export async function stopProcess(name: string) {
  if (!daemonRunning()) return null;
  return withPm2(async () => { await call('stop', name); return describeLocal(name); }).catch(() => null);
}

export async function deleteProcess(name: string) {
  if (!daemonRunning()) return false;
  return withPm2(async () => { await call('delete', name); return true; }).catch(() => false);
}

/** Stop every process and the daemon itself. */
export async function killDaemon() {
  if (!daemonRunning()) return false;
  return withPm2(async () => { await call('killDaemon'); return true; }).catch(() => false);
}

/** Save the running processes: what `pm2 resurrect` brings back on boot. */
export async function saveProcesses(): Promise<string[]> {
  return withPm2(async () => {
    await call('dump');
    return (await call<any[]>('list')).filter((p) => p.pm2_env?.status === 'online').map((p) => p.name);
  });
}

async function describeLocal(name: string) {
  const d = await call<any[]>('describe', name);
  return d?.[0] ? info(d[0]) : null;
}

// ─── the core process ────────────────────────────────────────

/**
 * pm2 config for THE core process — the generator. One process, tenant-less,
 * serves every tenant in-process. Cluster in production, fork in development.
 * Its env comes from config/core.json.
 */
export function coreConfig(): ProcessConfig {
  return {
    name: CORE_PROCESS_NAME,
    namespace: projectName,
    // No top-level await in it: pm2 loads it with require() on Bun.
    script: 'packages/loopar/bin/core.js',
    cwd: projectPath,
    interpreter: process.execPath,
    exec_mode: coreEnv() === 'production' ? 'cluster' : 'fork',
    instances: 1,
    // Zero-downtime reload: pm2 keeps the old worker serving until the new
    // one sends process.send('ready') — after it listens and has warmed the
    // active tenants (core/server/warm-boot.ts). listen_timeout caps the wait
    // if a tenant hangs; kill_timeout lets the old worker drain.
    wait_ready: true,
    // Every log line carries its time (ms): the TUI merges stdout and stderr
    // back into one chronological stream (core/logging/tenant-log.ts STAMP_RE).
    log_date_format: LOG_DATE_FORMAT,
    listen_timeout: 60000,
    kill_timeout: 10000,
    env: coreEnvVars(),
  };
}

/** pm2 status of the core: 'online' | 'stopped' | 'errored' | … */
export async function coreProcessStatus(): Promise<string> {
  return (await describeProcess(CORE_PROCESS_NAME))?.status || 'stopped';
}

/**
 * Start the core. Never touches a core that is already online: pm2.start()
 * with a config for an existing app is a hard stop+start. Callers that want
 * new code/env live use restartCoreProcess() or ensureCoreProcess().
 */
export async function startCoreProcess() {
  const config = coreConfig();
  if ((await coreProcessStatus()) === 'online') {
    console.log(chalk.gray(`Core "${config.name}" already online — left untouched.`));
    return true;
  }
  console.log(chalk.cyan(`Starting core "${config.name}" (${config.env.NODE_ENV}) on :${config.env.PORT} — serves all tenants`));
  return startProcess(config);
}

/**
 * Reload the core through a transient ecosystem file: the public pm2 path
 * that re-applies config/core.json env on reload (updateEnv), which a reload
 * by name cannot do.
 */
const reloadCoreFromConfig = (config: ProcessConfig) => {
  const file = path.join(os.tmpdir(), `${projectName}-loopar-core.json`);
  fs.writeFileSync(file, JSON.stringify({ apps: [config] }));
  return call('reload', file).finally(() => { try { fs.unlinkSync(file); } catch { /* gone */ } });
};

/**
 * Restart the core, re-reading config/core.json. Graceful reload when the
 * running process allows it (online, same exec_mode, started with
 * wait_ready); otherwise a full delete + start.
 */
export async function restartCoreProcess() {
  const config = coreConfig();
  try {
    return await withPm2(async () => {
      const env = (await call<any[]>('describe', CORE_PROCESS_NAME).catch(() => []))?.[0]?.pm2_env;
      const reloadable = env?.status === 'online'
        && env.exec_mode === `${config.exec_mode}_mode`
        && env.wait_ready === true
        && env.log_date_format === config.log_date_format
        && env.exec_interpreter === config.interpreter;
      if (reloadable) {
        // pm2 only overlaps old/new workers in cluster mode; in fork mode (dev)
        // a "reload" is a plain restart.
        console.log(config.exec_mode === 'cluster'
          ? chalk.cyan(`Reloading core "${config.name}" (zero-downtime)…`)
          : chalk.cyan(`Restarting core "${config.name}" (fork/dev mode — brief restart)…`));
        await reloadCoreFromConfig(config);
        return true;
      }
      if (env?.status === 'online') {
        console.log(chalk.yellow(`Full restart of "${config.name}" (mode or runtime change) — brief downtime.`));
      }
      await call('delete', CORE_PROCESS_NAME).catch(() => {});
      console.log(chalk.cyan(`Starting core "${config.name}" (${config.env.NODE_ENV}) on :${config.env.PORT} — serves all tenants`));
      await call('start', config);
      return true;
    });
  } catch (e) {
    console.error(chalk.red(`❌ ${(e as Error).message || e}`));
    return false;
  }
}

/** Stopped → start; online → graceful reload with the current code and config/core.json. */
export async function ensureCoreProcess() {
  return (await coreProcessStatus()) === 'online' ? restartCoreProcess() : startCoreProcess();
}

// ─── messages and live logs ──────────────────────────────────

/**
 * A pm2 client of its own (one per caller): connecting/disconnecting it never
 * drops another caller's bus (the TUI's Logs tab keeps one open).
 */
const ownClient = () => new (pm2 as any).custom({ pm2_home: process.env.PM2_HOME });
const clientCall = (c: any, fn: string, ...args: any[]): Promise<any> =>
  new Promise((res, rej) => c[fn](...args, (e: any, r: any) => (e ? rej(e) : res(r))));

/**
 * Send a message to a managed process and wait for its reply: the first
 * process message (process.send({ type: 'process:msg', data })) for which
 * `match(message)` is true. The message is { data } as the process sent it.
 */
export async function askProcess(name: string, packet: unknown, match: (msg: any) => boolean, { timeoutMs = 8000 } = {}) {
  if (!daemonRunning()) throw Object.assign(new Error('the server is not running'), { code: 'CORE_DOWN' });
  const c = ownClient();
  await clientCall(c, 'connect');
  let bus: any = null;
  try {
    const procs = await clientCall(c, 'describe', name);
    const proc = (procs || []).find((p: any) => p.pm2_env?.status === 'online');
    if (!proc) throw Object.assign(new Error('the server is not running'), { code: 'CORE_DOWN' });
    bus = await clientCall(c, 'launchBus');
    const reply = new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(Object.assign(new Error('the server did not answer (restart it to load the new code)'), { code: 'CORE_TIMEOUT' })), timeoutMs);
      bus.on('process:msg', (m: any) => {
        if (m?.process?.name !== name || !match(m)) return;
        clearTimeout(timer);
        resolve(m);
      });
    });
    await clientCall(c, 'sendDataToProcessId', proc.pm_id, packet);
    return await reply;
  } finally {
    try { bus?.close?.(); } catch { /* gone */ }
    try { c.disconnect(); } catch { /* gone */ }
  }
}

/**
 * Every stdout/stderr line of the managed processes, live (pm2's bus — what
 * `pm2 logs` uses). Resolves false when the daemon can't be reached; `onClose`
 * runs if the stream drops later.
 */
export async function subscribeLogs(
  onLine: (name: string, stream: 'out' | 'err', line: string, at: number) => void,
  onClose: () => void = () => {},
): Promise<boolean> {
  if (!daemonRunning()) return false;
  const c = ownClient();
  try {
    await clientCall(c, 'connect');
    const bus = await clientCall(c, 'launchBus');
    const relay = (stream: 'out' | 'err') => (p: any) => {
      for (const line of String(p?.data ?? '').split('\n')) {
        if (line !== '') onLine(p?.process?.name, stream, line, p?.at || Date.now());
      }
    };
    bus.on('log:out', relay('out'));
    bus.on('log:err', relay('err'));
    bus.on('close', onClose);
    return true;
  } catch {
    try { c.disconnect(); } catch { /* never connected */ }
    return false;
  }
}
