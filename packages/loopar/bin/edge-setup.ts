'use strict';

/**
 * Edge setup — what the machine needs before the core takes :80/:443
 * (core/edge), done by Loopar instead of by hand. Runs before every core
 * start/restart (process-manager), from the CLI and the TUI alike:
 *
 *   1. config/core.json: moves a leftover `caddy` section into `edge`
 *      (acmeEmail → edge.email) and removes it.
 *   2. Linux: lets the Bun binary bind ports below 1024 without root
 *      (setcap cap_net_bind_service). Lost on every Bun upgrade, so it is
 *      checked each time.
 *   3. A Caddy still running from before would hold the ports: it is
 *      stopped and kept from starting again (systemd / Homebrew service).
 *
 * Commands that need root go through `sudo -n` when nobody can type a
 * password (supervisor, TUI): if sudo asks for one, the step is skipped and
 * the exact command to run is printed instead. Never throws.
 */

import fs from 'node:fs';
import { $ } from 'bun';
import { edgeEnabled, edgeConfig, readCoreConfig, setCoreConfig, dropCoreConfigKey } from '../core/config/core-config.ts';

type Log = (message: string) => void;

/** `sudo` may only ask for a password in a plain interactive terminal (not the TUI's raw mode). */
const sudo = () => (process.stdin.isTTY && !(process.stdin as any).isRaw ? 'sudo' : 'sudo -n');

/** Run a command line; never throws. */
async function sh(cmd: string) {
  const r = await $`${{ raw: cmd }}`.quiet().nothrow();
  return { ok: r.exitCode === 0, out: `${r.stdout}${r.stderr}`.trim() };
}

/**
 * Is `bin` installed? Bun.which over PATH plus the sbin directories, which a
 * non-root PATH may leave out (setcap and getcap live in /usr/sbin). Not
 * `command -v`: Bun's shell has no such builtin.
 */
const has = async (bin: string) =>
  !!Bun.which(bin, { PATH: `${process.env.PATH || ''}:/usr/local/sbin:/usr/sbin:/sbin` });
const binPath = (bin: string) =>
  Bun.which(bin, { PATH: `${process.env.PATH || ''}:/usr/local/sbin:/usr/sbin:/sbin` }) || bin;

/**
 * 1. A `caddy` section left in config/core.json moves into `edge`:
 * acmeEmail → edge.email, and `enabled: false` (an install that didn't own
 * the machine's front door — another install's Caddy) → edge.enabled false,
 * so this install doesn't take :80/:443 from the other one.
 */
export function migrateCaddyConfig(log: Log = console.log) {
  const file = readCoreConfig() as Record<string, any>;
  if (!file.caddy) return false;
  const moved: string[] = [];
  const edge: Record<string, any> = {};
  const email = file.caddy.acmeEmail;
  if (email && !file.edge?.email) { edge.email = email; moved.push('email → edge.email'); }
  const off = [false, 'false', 0, '0'].includes(file.caddy.enabled);
  if (off && file.edge?.enabled === undefined) { edge.enabled = false; moved.push('enabled: false → edge.enabled: false'); }
  if (Object.keys(edge).length) setCoreConfig({ edge });
  dropCoreConfigKey('caddy');
  log(`config/core.json: "caddy" section removed${moved.length ? ` (${moved.join(', ')})` : ''}`);
  return true;
}

/** 2. Linux: may this Bun bind low ports? Grant it if not. */
export async function ensureLowPorts(log: Log = console.log, warn: Log = console.warn) {
  if (process.platform !== 'linux' || process.getuid?.() === 0) return true;
  const { httpPort, httpsPort, https } = edgeConfig();
  if (Math.min(httpPort, https ? httpsPort : Infinity) >= 1024) return true;

  const bin = fs.realpathSync(process.execPath);
  const manual = `sudo setcap cap_net_bind_service=+ep "${bin}"`;
  if (await has('getcap')) {
    const caps = await sh(`${binPath('getcap')} "${bin}"`);
    if (caps.out.includes('cap_net_bind_service')) return true;
  }
  if (!(await has('setcap'))) {
    warn(`edge: Bun can't bind :${httpPort} and setcap is missing (Debian/Ubuntu: sudo apt install libcap2-bin), then: ${manual}`);
    return false;
  }
  const r = await sh(`${sudo()} ${binPath('setcap')} cap_net_bind_service=+ep "${bin}"`);
  if (r.ok) {
    log(`edge: Bun may now bind ports below 1024 (${bin})`);
    return true;
  }
  warn(`edge: couldn't let Bun bind :${httpPort} (${r.out || 'sudo needs a password'}). Run once: ${manual}`);
  return false;
}

/** 3. Stop a Caddy that would hold :80/:443, and keep it from coming back. */
export async function stopCaddy(log: Log = console.log, warn: Log = console.warn) {
  if (!(await sh('pgrep -x caddy')).ok) return true;
  const done: string[] = [];

  if (process.platform === 'linux' && await has('systemctl')) {
    const unit = await sh('systemctl is-enabled caddy');
    const active = await sh('systemctl is-active caddy');
    if (unit.ok || active.ok) {
      const r = await sh(`${sudo()} systemctl disable --now caddy`);
      if (r.ok) done.push('systemd service disabled and stopped');
      else warn(`edge: Caddy's service is running and couldn't be stopped (${r.out || 'sudo needs a password'}). Run: sudo systemctl disable --now caddy`);
    }
  }
  if (process.platform === 'darwin' && await has('brew')) {
    const listed = await sh('brew services list');
    if (/^caddy\s+(started|scheduled)/m.test(listed.out)) {
      const r = await sh('brew services stop caddy');
      if (r.ok) done.push('Homebrew service stopped');
    }
  }
  // A Caddy started by hand (or by Loopar before): its admin API stops it.
  if ((await sh('pgrep -x caddy')).ok && await has('caddy')) {
    const r = await sh(`${binPath('caddy')} stop`);
    if (r.ok) done.push('stopped');
  }

  if ((await sh('pgrep -x caddy')).ok) {
    warn('edge: a Caddy process is still running and may hold :80/:443 — stop it (it is no longer used by Loopar).');
    return false;
  }
  if (done.length) log(`edge: Caddy is no longer used by Loopar — ${done.join(', ')}`);
  return true;
}

/** Everything above, best-effort, before the core starts. */
export async function prepareEdge({ log = console.log as Log, warn = console.warn as Log } = {}) {
  try {
    migrateCaddyConfig(log);
    if (!edgeEnabled()) return;
    await stopCaddy(log, warn);
    await ensureLowPorts(log, warn);
  } catch (err) {
    warn(`edge setup skipped: ${(err as Error).message}`);
  }
}
