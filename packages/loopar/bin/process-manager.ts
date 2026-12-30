/**
 * Process management for the CLI, the TUI (loopar-tui) and the build: the
 * core (`loopar-core`) and helpers such as build-watch, run by Loopar's own
 * supervisor (packages/loopar/bin/supervisor/). No per-tenant processes: the
 * core serves every tenant in-process. Its config comes from config/core.json.
 */
import { styleText } from 'node:util';
import os from 'node:os';
import { corePort, coreEnv, coreEnvVars, coreInstances } from 'loopar/core/config/core-config';
import {
  connect,
  describeProcess,
  startProcess as supervisorStart,
  reloadProcess,
} from './supervisor/client.ts';
import { projectPath, projectName, LOG_DATE_FORMAT, type ProcessConfig } from './supervisor/protocol.ts';
import { assertAppsLoad } from './code-check.ts';

export { corePort, coreEnv, projectPath, projectName, LOG_DATE_FORMAT };
export {
  listProcesses, describeProcess, stopProcess, deleteProcess,
  saveProcesses, killDaemon, daemonRunning, processStats,
} from './supervisor/client.ts';

export const CORE_PROCESS_NAME = 'loopar-core';
/**
 * One-shot commands the TUI runs under the supervisor (bin/task.ts): never
 * restarted, never brought back at boot; their exit code says how they ended.
 */
export const BUILD_PROCESS_NAME = 'loopar-build';

/** Start an arbitrary process (helpers like build-watch). */
export async function startProcess(config: ProcessConfig) {
  try { await supervisorStart(config); return true; }
  catch (e) { console.error(styleText('red', `❌ ${(e as Error).message}`)); return false; }
}

/**
 * How many cores serve the port: config/core.json `instances` ("max" = one per
 * CPU), in production on Linux only (they share it with Bun.serve reusePort,
 * which only Linux balances). Elsewhere, one.
 */
export function coreCount() {
  if (coreEnv() !== 'production' || process.platform !== 'linux') return 1;
  const n = coreInstances();
  return n === 'max' ? Math.max(1, os.availableParallelism?.() ?? os.cpus().length) : n;
}

/**
 * Supervisor config for THE core process — the generator. One process,
 * tenant-less, serves every tenant in-process; with several cores it is the
 * primary and starts the others (core/cluster/cluster.ts). Its env comes from config/core.json.
 */
export function coreConfig(): ProcessConfig {
  // Reload without a gap where the kernel balances a shared port (Linux):
  // the new core binds beside the old one (Bun.serve reusePort) and the old
  // one drains once the new one is ready. Development restarts instead
  // (Vite's HMR port can't be shared, and nobody needs zero downtime there).
  const overlapReload = coreEnv() === 'production' && process.platform === 'linux';
  const cores = coreCount();
  return {
    name: CORE_PROCESS_NAME,
    script: 'packages/loopar/bin/core.js',
    // The Bun of who starts it: a supervisor from before an update may run on another.
    interpreter: process.execPath,
    cwd: projectPath,
    // Online only once the core listens and has warmed the active tenants
    // (process.send('ready') in core/server/warm-boot.ts); listenTimeout caps
    // the wait if a tenant hangs, killTimeout lets the old process drain.
    // A reload that runs out of time is given up (the old core keeps serving),
    // so it gets longer: many tenants may take a while to warm.
    waitReady: true,
    // The primary is ready once its siblings are (each warms every tenant).
    listenTimeout: overlapReload ? 180000 : 60000,
    killTimeout: 10000,
    overlapReload,
    env: {
      ...(coreEnvVars() as Record<string, string | boolean>),
      ...(overlapReload ? { LOOPAR_REUSE_PORT: '1' } : {}),
      LOOPAR_CORE_COUNT: String(cores),
    },
  };
}

/**
 * Run `bun <args…>` under the supervisor as process `name` (bin/task.ts): a
 * build, an install, the check, a CLI command. It runs apart from whoever
 * started it — closing the TUI doesn't stop it.
 */
export async function startTaskProcess({ name, args, env = {} }: { name: string; args: string[]; env?: Record<string, string> }) {
  await supervisorStart({
    name,
    script: 'bin/task.ts',
    args,
    cwd: projectPath,
    autorestart: false,
    killTimeout: 15000,
    env,
  });
}

/** Supervisor status of the core: 'online' | 'launching' | 'stopped' | 'errored' | … */
export async function coreProcessStatus(): Promise<string> {
  return (await describeProcess(CORE_PROCESS_NAME))?.status || 'stopped';
}

/** Prepare the machine for the core's edge (low ports, no Caddy left holding them). */
async function prepareMachine() {
  const { prepareEdge } = await import('./edge-setup.ts');
  await prepareEdge({
    log: (m) => console.log(styleText('gray', m)),
    warn: (m) => console.warn(styleText('yellow', `⚠️  ${m}`)),
  });
}

/** Start the core. A core that is already online is left untouched. */
export async function startCoreProcess() {
  const config = coreConfig();
  if ((await coreProcessStatus()) === 'online') {
    console.log(styleText('gray', `Core "${config.name}" already online — left untouched.`));
    return true;
  }
  await prepareMachine();
  const cores = Number(config.env!.LOOPAR_CORE_COUNT || 1);
  console.log(styleText('cyan', `Starting core "${config.name}" (${config.env!.NODE_ENV}) on :${config.env!.PORT}${cores > 1 ? ` with ${cores} cores` : ''} — serves all tenants`));
  return startProcess(config);
}

/**
 * Restart the core, re-reading config/core.json. In production on Linux the
 * new core takes over before the old one drains (no gap, and the old one
 * keeps serving if the new one fails to start); elsewhere a brief restart.
 *
 * In production a core that is serving is only replaced when every installed
 * app loads with the code on disk (code-check.ts): it throws otherwise, and
 * the current core goes on. `force` skips that check.
 */
export async function restartCoreProcess({ force = false } = {}) {
  if (!force && coreEnv() === 'production' && (await coreProcessStatus()) === 'online') await assertAppsLoad(projectPath);
  await prepareMachine();
  const config = coreConfig();
  console.log(styleText('cyan', `${config.overlapReload ? 'Reloading' : 'Restarting'} core "${config.name}"…`));
  try { await reloadProcess(CORE_PROCESS_NAME, config); return true; }
  catch (e) { console.error(styleText('red', `❌ ${(e as Error).message}`)); return false; }
}

/** Stopped → start; online → restart with the current code and config/core.json. */
export async function ensureCoreProcess({ force = false } = {}) {
  return (await coreProcessStatus()) === 'online' ? restartCoreProcess({ force }) : startCoreProcess();
}

/**
 * Follow the messages a managed process sends (process.send), until close():
 * `onData` gets each one; `onClosed` runs if the supervisor connection drops.
 * Rejects when the supervisor isn't running.
 */
export async function watchProcess(name: string, onData: (data: any) => void, { onClosed = () => {} }: { onClosed?: () => void } = {}) {
  const c = await connect({ autostart: false }).catch(() => null);
  if (!c) throw Object.assign(new Error('the server is not running'), { code: 'CORE_DOWN' });
  let closed = false;
  c.onClose(() => { if (!closed) onClosed(); });
  c.onMessage((from, data) => { if (from === name) onData(data); });
  try { await c.request('subscribe'); }
  catch (e) { closed = true; c.close(); throw e; }
  return { close() { closed = true; c.close(); } };
}

/**
 * Send a message to a managed process and wait for its reply: the first
 * message from that process for which `match` returns true.
 */
export async function askProcess(name: string, packet: unknown, match: (data: any) => boolean, { timeoutMs = 8000 } = {}) {
  const c = await connect({ autostart: false }).catch(() => null);
  if (!c) throw Object.assign(new Error('the server is not running'), { code: 'CORE_DOWN' });
  try {
    const info = await c.request('describe', { name });
    if (info?.status !== 'online') throw Object.assign(new Error('the server is not running'), { code: 'CORE_DOWN' });
    await c.request('subscribe');
    const reply = new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(Object.assign(new Error('the server did not answer (restart it to load the new code)'), { code: 'CORE_TIMEOUT' })), timeoutMs);
      c.onMessage((from, data) => {
        if (from !== name || !match(data)) return;
        clearTimeout(timer);
        resolve(data);
      });
    });
    await c.request('send', { name, data: packet });
    return await reply;
  } finally {
    c.close();
  }
}
