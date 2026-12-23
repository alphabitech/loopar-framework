/**
 * `bun loopar supervisor install | uninstall` — hand the supervisor over to
 * systemd / launchd, and take it back (see service.ts).
 *
 * Installing moves the supervisor that runs now into the service, so the
 * sites are down for a few seconds. If the service doesn't bring the core
 * back, everything is left as it was: running, without a service.
 */
import fs from 'node:fs';
import path from 'node:path';
import { CORE_PROCESS_NAME, startCoreProcess, startProcess } from '../process-manager.ts';
import { command, listProcesses, describeProcess, saveProcesses, killDaemon } from './client.ts';
import { STATE_DIR } from './protocol.ts';
import {
  serviceStatus, serviceContent, serviceFile, serviceName, startService, unloadService, asRoot, run,
  type ServiceManager,
} from './service.ts';

type Log = (message: string) => void;

/** How long the core may take to be back (it warms every tenant). */
const CORE_BACK_MS = 200_000;

/** sudo needs a password and there is nowhere to type it: run `command` in a terminal. */
export class NeedsTerminal extends Error {
  command: string;
  constructor(verb: string) {
    const cmd = `bun loopar supervisor ${verb}`;
    super(`it needs sudo, which asks for a password here. Run it in a terminal: ${cmd}`);
    this.command = cmd;
  }
}

/** Does the service run the supervisor that answers now? */
async function managed() {
  const ping = await command<{ pid: number }>('ping', {}, { autostart: false }).catch(() => null);
  return !!ping && (await serviceStatus()).pid === ping.pid;
}

async function must(what: string, ran: Promise<{ ok: boolean; out: string }>) {
  const r = await ran;
  if (!r.ok) throw new Error(`${what}: ${r.out || 'failed'}`);
}

/** What stops either change before it touches anything. */
async function ready(verb: string): Promise<ServiceManager> {
  if (process.getuid?.() === 0 && !process.env.LOOPAR_SYSTEMD_ROOT) {
    throw new Error('run it as your normal user, not with sudo: a root-owned supervisor makes every project file root-owned');
  }
  const status = await serviceStatus();
  if (!status.manager) throw new Error('this machine has no systemd or launchd (a container?): what starts it must keep it running');
  if (status.foreign) throw new Error(`the service ${status.name} already runs another project (${status.foreign}). Rename this folder or uninstall that one`);
  const task = (await listProcesses()).find((p) => p.config.autorestart === false && (p.status === 'online' || p.status === 'launching'));
  if (task) throw new Error(`${task.name} is running and would be stopped: wait for it to finish`);
  // Asked once, before anything changes.
  if (status.manager === 'systemd' && !(await asRoot(['true'])).ok) throw new NeedsTerminal(verb);
  return status.manager;
}

async function writeService(manager: ServiceManager) {
  const file = serviceFile(manager);
  if (manager === 'launchd') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, serviceContent(manager));
    return;
  }
  const draft = path.join(STATE_DIR, serviceName(manager));
  fs.writeFileSync(draft, serviceContent(manager));
  await must(`could not write ${file}`, asRoot(['install', '-m', '644', draft, file]));
  await must('systemctl daemon-reload', asRoot(['systemctl', 'daemon-reload']));
}

async function removeService(manager: ServiceManager) {
  await unloadService(manager);
  const file = serviceFile(manager);
  if (manager === 'launchd') { fs.rmSync(file, { force: true }); return; }
  await must(`could not remove ${file}`, asRoot(['rm', '-f', file]));
  await asRoot(['systemctl', 'daemon-reload']);
}

/** Wait for the core under the service. Throws with the reason when it doesn't come. */
async function coreBack(manager: ServiceManager) {
  const until = Date.now() + CORE_BACK_MS;
  while (Date.now() < until) {
    const core = await describeProcess(CORE_PROCESS_NAME);
    if (core?.status === 'online') {
      if (await managed()) return;
      throw new Error(`another supervisor started outside ${manager} meanwhile`);
    }
    if (core?.status === 'errored') throw new Error('the core did not start; its logs show why (bun loopar logs)');
    await Bun.sleep(250);
  }
  throw new Error('the core did not come back in time; its logs show why (bun loopar logs)');
}

/** What the service can do is what it does: 'installed', or 'updated' / 'already' when it was there. */
export async function installService({ log = console.log as Log } = {}): Promise<'installed' | 'updated' | 'already'> {
  const manager = await ready('install');
  if ((await describeProcess(CORE_PROCESS_NAME))?.status !== 'online') {
    log('Starting the core');
    if (!(await startCoreProcess())) throw new Error('the core does not start; its logs show why (bun loopar logs)');
  }
  // What the service brings back.
  const saved = await saveProcesses();
  if (!saved.includes(CORE_PROCESS_NAME)) throw new Error('the core is not running');

  const before = await serviceStatus();
  const inside = await managed();
  if (before.current && before.enabled && inside) return 'already';

  try {
    if (!before.current) {
      log(`Writing ${before.file}`);
      await writeService(manager);
    }
    if (manager === 'systemd') await must('systemctl enable', asRoot(['systemctl', 'enable', serviceName(manager)]));
    // systemd reads the new file for the next start; launchd only when it is loaded again.
    if (inside && manager === 'systemd') return 'updated';

    log(`Moving the supervisor to ${manager}: the sites are down for a few seconds`);
    await killDaemon();
    if (manager === 'launchd') await run(['launchctl', 'bootout', `gui/${process.getuid?.()}/${serviceName(manager)}`]);
    await must(`${manager} could not start it`, startService(manager));
    log('Waiting for the core');
    await coreBack(manager);
    return before.installed ? 'updated' : 'installed';
  } catch (e) {
    log('It failed: leaving the supervisor as it was, without a service');
    await removeService(manager).catch(() => { /* the error that matters is the first one */ });
    const up = await startCoreProcess();
    throw new Error(`${(e as Error).message}. ${up ? 'The server runs, without a service' : 'The server is DOWN: start it with bun loopar serve'}`, { cause: e });
  }
}

/** Remove the service; what it ran goes on, started by hand. False when there was none. */
export async function uninstallService({ log = console.log as Log } = {}): Promise<boolean> {
  if (!(await serviceStatus()).installed) return false;
  const manager = await ready('uninstall');
  const inside = await managed();
  const running = (await listProcesses())
    .filter((p) => (p.status === 'online' || p.status === 'launching') && p.config.autorestart !== false)
    .map((p) => p.config);
  log(`Removing ${serviceFile(manager)}${inside ? ': the sites are down for a few seconds' : ''}`);
  if (inside) await killDaemon();
  await removeService(manager);
  if (inside) {
    log('Starting what it ran');
    for (const config of running) {
      const ok = config.name === CORE_PROCESS_NAME ? await startCoreProcess() : await startProcess(config);
      if (!ok) throw new Error(`the service was removed, but ${config.name} did not start: bun loopar serve`);
    }
  }
  return true;
}
