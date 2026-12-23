/**
 * The supervisor as a boot service — what keeps the supervisor itself alive.
 *
 * systemd (Linux) or launchd (macOS) starts it with the machine and starts it
 * again if it dies; `bun loopar supervisor install` sets it up (service-setup.ts).
 * This file only knows the service: what it looks like, how it is, how to
 * start it. The daemon knows nothing of it but the flag it is started with.
 *
 * systemd needs root for its changes: they go through sudo, which may only
 * ask for a password in a plain terminal (not in the TUI, nor in the core).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { projectPath, projectName, DAEMON_SCRIPT, STATE_DIR } from './protocol.ts';

/** Another root for systemd's folders (tests). */
const ROOT = process.env.LOOPAR_SYSTEMD_ROOT || '';

/** Bun looks executables up in the PATH the process started with; this follows process.env. */
const which = (bin: string) => Bun.which(bin, { PATH: process.env.PATH });

export type ServiceManager = 'systemd' | 'launchd';

export interface ServiceStatus {
  /** null: this machine has neither (a container). */
  manager: ServiceManager | null;
  /** systemd unit, or launchd label. */
  name: string;
  file: string;
  installed: boolean;
  /** The installed file is what this version writes. */
  current: boolean;
  /** Starts with the machine. */
  enabled: boolean;
  /** The supervisor the service runs now. */
  pid: number | null;
  /** The name belongs to another project, in this folder. */
  foreign: string | null;
}

export function serviceManager(): ServiceManager | null {
  if (!ROOT && process.platform === 'darwin') return 'launchd';
  return fs.existsSync(`${ROOT}/run/systemd/system`) && which('systemctl') ? 'systemd' : null;
}

const base = `loopar-${projectName}`.replace(/[^A-Za-z0-9_.-]/g, '-');
const label = `build.loopar.${base}`;
export const serviceName = (manager = serviceManager()) => (manager === 'launchd' ? label : `${base}.service`);
export const serviceFile = (manager = serviceManager()) => (manager === 'launchd'
  ? path.join(os.homedir(), 'Library', 'LaunchAgents', `${label}.plist`)
  : `${ROOT}/etc/systemd/system/${base}.service`);
const domain = () => `gui/${process.getuid?.() ?? 0}`;

// ─── what it looks like ──────────────────────────────────────

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** systemd reads % as a specifier, and splits a command on spaces. */
const percent = (s: string) => s.replace(/%/g, '%%');
const word = (s: string) => (/[\s"'\\$]/.test(s) ? `"${percent(s).replace(/[\\"]/g, '\\$&').replace(/\$/g, '$$$$')}"` : percent(s));

export function systemdUnit({ project = projectPath, user = os.userInfo().username, bun = process.execPath } = {}) {
  return `[Unit]
Description=Loopar (${percent(path.basename(project))})
After=network.target
StartLimitIntervalSec=0

[Service]
Type=simple
User=${user}
WorkingDirectory=${percent(project)}
ExecStart=${word(bun)} ${word(DAEMON_SCRIPT)} --resurrect
Restart=on-failure
RestartSec=2
KillMode=mixed

[Install]
WantedBy=multi-user.target
`;
}

export function launchdPlist({ project = projectPath, bun = process.execPath } = {}) {
  const logFile = xml(path.join(STATE_DIR, 'logs', 'supervisor.log'));
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${xml(label)}</string>
  <key>ProgramArguments</key>
  <array><string>${xml(bun)}</string><string>${xml(DAEMON_SCRIPT)}</string><string>--resurrect</string></array>
  <key>WorkingDirectory</key><string>${xml(project)}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>StandardOutPath</key><string>${logFile}</string>
  <key>StandardErrorPath</key><string>${logFile}</string>
</dict>
</plist>
`;
}

export const serviceContent = (manager: ServiceManager) => (manager === 'launchd' ? launchdPlist() : systemdUnit());

/** The project an installed service file runs. */
export function projectOf(content: string) {
  const unit = /^WorkingDirectory=(.*)$/m.exec(content);
  if (unit) return unit[1].replace(/%%/g, '%');
  const plist = /<key>WorkingDirectory<\/key>\s*<string>(.*?)<\/string>/s.exec(content);
  return plist ? plist[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : null;
}

export function readServiceFile(manager: ServiceManager) {
  try { return fs.readFileSync(serviceFile(manager), 'utf8'); } catch { return null; }
}

// ─── running commands ────────────────────────────────────────

export interface Ran { ok: boolean; out: string }

export async function run(argv: string[], { stdin = 'ignore' as 'ignore' | 'inherit' } = {}): Promise<Ran> {
  try {
    const p = Bun.spawn([which(argv[0]) ?? argv[0], ...argv.slice(1)], { env: process.env, stdin, stdout: 'pipe', stderr: 'pipe' });
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    return { ok: code === 0, out: `${out}${err}`.trim() };
  } catch (e) {
    return { ok: false, out: (e as Error).message };
  }
}

/** Someone can type sudo's password here (not in the TUI's raw mode). */
const canAsk = () => !!process.stdin.isTTY && !(process.stdin as { isRaw?: boolean }).isRaw;

/** Run as root. Without a terminal to ask in, only if sudo needs no password. */
export const asRoot = (argv: string[]) => (canAsk()
  ? run(['sudo', ...argv], { stdin: 'inherit' })
  : run(['sudo', '-n', ...argv]));

// ─── how it is ───────────────────────────────────────────────

export async function serviceStatus(): Promise<ServiceStatus> {
  const manager = serviceManager();
  const status: ServiceStatus = {
    manager, name: serviceName(manager), file: serviceFile(manager),
    installed: false, current: false, enabled: false, pid: null, foreign: null,
  };
  const content = manager && readServiceFile(manager);
  if (!manager || !content) return status;
  const project = projectOf(content);
  if (project !== projectPath) return { ...status, foreign: project || 'an unknown folder' };

  status.installed = true;
  status.current = content === serviceContent(manager);
  if (manager === 'systemd') {
    const { out } = await run(['systemctl', 'show', status.name, '-p', 'MainPID', '-p', 'UnitFileState']);
    status.pid = Number(/^MainPID=(\d+)/m.exec(out)?.[1]) || null;
    status.enabled = /^UnitFileState=enabled/m.test(out);
  } else {
    const { ok, out } = await run(['launchctl', 'print', `${domain()}/${label}`]);
    status.pid = Number(/^\s*pid = (\d+)/m.exec(out)?.[1]) || null;
    status.enabled = ok;
  }
  return status;
}

export interface ServiceSummary {
  /** ok: protected · warn: needs attention · off: not there, and that's fine. */
  level: 'ok' | 'warn' | 'off';
  text: string;
}

/** The service in a few words, given the supervisor that runs now. */
export function serviceSummary(s: ServiceStatus, { daemonPid, production }: { daemonPid: number | null; production: boolean }): ServiceSummary {
  if (s.foreign) return { level: 'warn', text: `${s.name} belongs to ${s.foreign}` };
  if (!s.manager) return { level: production ? 'warn' : 'off', text: 'no systemd or launchd here to keep it running' };
  if (!s.installed) {
    return production
      ? { level: 'warn', text: 'not installed · nothing starts it again if it dies' }
      : { level: 'off', text: 'not installed · not needed in development' };
  }
  if (daemonPid && s.pid !== daemonPid) return { level: 'warn', text: `installed, but it runs outside ${s.manager} · install it again` };
  if (!s.enabled) return { level: 'warn', text: `${s.manager}, but it doesn't start with the machine · install it again` };
  return { level: 'ok', text: `${s.manager} · starts with the machine, and again if it dies` };
}

// ─── starting and stopping it ────────────────────────────────

/** systemd / launchd: start the installed service now. */
export async function startService(manager: ServiceManager): Promise<Ran> {
  if (manager === 'systemd') return asRoot(['systemctl', 'start', serviceName(manager)]);
  // Loaded but stopped (after `kill`): kickstart. Not loaded: bootstrap, which starts it.
  const kicked = await run(['launchctl', 'kickstart', `${domain()}/${label}`]);
  return kicked.ok ? kicked : run(['launchctl', 'bootstrap', domain(), serviceFile(manager)]);
}

/** Take the service out of the running system: stopped, and not started again. */
export const unloadService = (manager: ServiceManager) => (manager === 'systemd'
  ? asRoot(['systemctl', 'disable', '--now', serviceName(manager)])
  : run(['launchctl', 'bootout', `${domain()}/${label}`]));

/**
 * Start the supervisor through its service, when this project has one: started
 * by hand, it would run outside of it, with nobody to start it again. False
 * when there is no service (or it can't be started from here).
 */
export async function startInstalledService(): Promise<boolean> {
  const manager = serviceManager();
  const content = manager && readServiceFile(manager);
  if (!manager || !content || projectOf(content) !== projectPath) return false;
  const started = await startService(manager);
  if (!started.ok) console.warn(`⚠️  ${serviceName(manager)} could not be started (${started.out || 'sudo needs a password'}): the supervisor runs outside ${manager}. To fix it: bun loopar supervisor install`);
  return started.ok;
}
