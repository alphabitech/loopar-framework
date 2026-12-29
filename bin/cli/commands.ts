import fs from 'fs';
import { spawn } from 'child_process';
import { $ } from 'bun';
import { fileURLToPath } from 'url';
import { styleText } from 'node:util';
import {
  startProcess,
  startCoreProcess,
  coreProcessStatus,
  ensureCoreProcess,
  restartCoreProcess,
  stopProcess,
  deleteProcess,
  killDaemon,
  processStats,
  projectName,
  projectPath,
  CORE_PROCESS_NAME,
} from 'loopar/bin/process-manager';
import { logPaths, STATE_DIR } from 'loopar/bin/supervisor/protocol';
const paint = (style: Parameters<typeof styleText>[0]) => (text: unknown) => styleText(style, String(text));
const [yellow, green, cyan, red, gray, white, bold] = (['yellow', 'green', 'cyan', 'red', 'gray', 'white', 'bold'] as const).map(paint);
const log = console.log;

/**
 * `bun loopar serve` → boot THE core (the generator).
 *
 * One tenant-less process serves every tenant in-process. Loopar's supervisor
 * (packages/loopar/bin/supervisor/) keeps it running. The core's edge serves
 * every tenant domain on :80/:443 (core/edge); the machine is prepared for it
 * before each start (bin/edge-setup.ts, called by the process manager).
 */
export async function host({ force = false } = {}) {
  await $`${process.execPath} bin/setup/ensure-site.ts`.quiet().nothrow();

  // Stopped → start. Online → graceful reload (picks up a git pull or a
  // config/core.json change without dropping requests). Never a hard
  // restart of a live core — see startCoreProcess.
  const ok = await ensureCoreProcess({ force }).catch((e) => refused(e));
  if (!ok) {
    const serving = (await coreProcessStatus()) === 'online';
    console.error(red(`\n❌ The core did not ${serving ? 'reload: the one from before keeps serving' : 'start'}. See why:  bun loopar logs\n`));
    process.exitCode = 1;
    return;
  }

  const { edgeEnabled, edgeConfig } = await import('loopar/core/config/core-config');
  if (!edgeEnabled()) {
    log(gray('Edge off (config/core.json edge.enabled = false) — tenants are served on the core port only.'));
  } else {
    const { httpPort, https } = edgeConfig();
    log(gray(`Edge: tenant domains on :${httpPort}${https ? ' and HTTPS (`bun loopar certs` shows the certificates)' : ' (HTTPS off)'}.`));
  }

  const { coreEnv } = await import('loopar/core/config/core-config');
  if (coreEnv() === 'production') {
    const { serviceStatus } = await import('loopar/bin/supervisor/service');
    const service = await serviceStatus();
    if (service.manager && !service.installed) log(yellow('⚠️  Nothing starts Loopar again after a reboot or if its supervisor dies. Once per server: bun loopar supervisor install'));
  }

  log(green(`\n✅ Core is up. Turn tenants On to serve them:  bun loopar tenant on <name>\n`));
}

/**
 * `bun loopar dev`  → set config/core.json nodeEnv=development, then boot the core.
 * `bun loopar prod` → same but production (see prod below).
 *
 * `serve` (host) boots in whatever mode the config already says; these are
 * the convenience shortcuts that also SET the mode.
 */
export async function dev() {
  const { setCoreMode } = await import('loopar/core/config/core-config');
  setCoreMode('development');
  log(cyan('Core mode → development (Vite / HMR)'));
  await host();
}

/**
 * `bun loopar prod` → set config/core.json nodeEnv=production, then boot the core.
 * Production serves the prebuilt dist and uses cluster mode. Refuses when no
 * build exists — run `bun run build` first (or `bun loopar dev` to develop).
 */
export async function prod() {
  const [{ setCoreMode }, { distIsReady }] = await Promise.all([
    import('loopar/core/config/core-config'),
    import('loopar/core/server/runtime-mode'),
  ]);
  if (!distIsReady()) {
    console.error(red('❌ No production build found in dist/.'));
    console.error(gray('   Run `bun run build` first (or `bun loopar dev` to run in development).'));
    process.exit(1);
  }
  setCoreMode('production');
  log(yellow('Core mode → production (prebuilt dist / cluster)'));
  await host();
}

/**
 * `bun loopar tenant <on|off|list> [name]` — the switchboard for the core.
 *
 * The core process is headless: tenants are turned On/Off by their STATUS in
 * sites/<name>/.env. The running core picks up the change within its registry
 * TTL and serves (or stops serving) the tenant on the next request — no
 * process to start or stop.
 *
 *   on     → STATUS=active   (tenant plugs into the core on next request)
 *   off    → STATUS=suspended (core serves a "suspended" page)
 *   grant  → make the tenant a control plane (operates every tenant)
 *   revoke → remove its control plane (never the last one)
 *   list   → show every tenant, its logical state and control plane
 */
export async function tenantCmd(sub?, name?) {
  const { tenant, tenants } = await import('loopar/bin/tenant/tenant-builder');
  const tenantOps = await import('loopar/bin/tenant/tenant-ops');
  const action = (sub || 'list').toLowerCase();

  if (action === 'list') {
    const rows = tenants().map(t => ({
      name: t.name,
      status: String(t.status || 'suspended').toLowerCase(),
      domain: t.domain || `${t.name}.localhost`,
      controlPlane: t.controlPlane,
    }));
    if (!rows.length) { log(yellow('No tenants in sites/.')); return; }
    log(bold('\nTenants:\n'));
    for (const r of rows) {
      const dot = r.status === 'suspended' ? red('●') : green('●');
      const cp = r.controlPlane ? cyan(' ◆ control plane') : '';
      log(`  ${dot} ${r.name.padEnd(20)} ${gray(r.status.padEnd(10))} ${gray(r.domain)}${cp}`);
    }
    log('');
    return;
  }

  if (!name) {
    console.error(red(`Usage: bun loopar tenant ${action} <name>`));
    process.exit(1);
  }
  if (!tenants().some(t => t.name === name)) {
    console.error(red(`Tenant "${name}" not found in sites/.`));
    process.exit(1);
  }

  if (action === 'on') {
    await tenant.saveTenant({ NAME: name, STATUS: 'active' });
    log(green(`✅ ${name} → active. It will serve on the next request to its domain.`));
    return;
  }

  if (action === 'off') {
    await tenant.saveTenant({ NAME: name, STATUS: 'suspended' });
    log(yellow(`⏸  ${name} → suspended. Its domain now shows the suspended page.`));
    return;
  }

  if (action === 'grant' || action === 'revoke') {
    const on = action === 'grant';
    try { await tenantOps.setControlPlane(name, on); }
    catch (err) { console.error(red(`❌ ${err.message}`)); process.exit(1); }
    log(on
      ? green(`✅ ${name} → control plane. It can operate every tenant (applies on its next request).`)
      : yellow(`⏸  ${name} → no longer a control plane.`));
    return;
  }

  console.error(red(`Unknown tenant action "${action}". Use: on | off | grant | revoke | list.`));
  process.exit(1);
}

export async function stop(name?) {
  const target = name || CORE_PROCESS_NAME;
  log(yellow(`Stopping ${target}...`));
  const info = await stopProcess(target);
  if (!info) log(gray(`${target} is not running.`));
}

/** `--force`: also when an installed app doesn't load with the new code. */
export async function restart(...args: string[]) {
  if (!await restartCoreProcess({ force: args.includes('--force') }).catch((e) => refused(e))) process.exitCode = 1;
}

/** The running core was kept (process-manager's restartCoreProcess): say why and stop. */
function refused(e: Error): never {
  console.error(red(`❌ ${e.message}`));
  console.error(gray('   The server keeps running the previous code. To go ahead anyway: bun loopar restart --force'));
  process.exit(1);
}

/** `bun loopar verify` → does every installed app load with the code on disk? */
export const verify = () => pass(['bin/build/check-code.ts']);

/**
 * Remove a process from the supervisor — the core by default, or a named
 * helper. sites/ folders stay on disk (a tenant is config, not a process).
 */
export async function del(name?) {
  const target = name || CORE_PROCESS_NAME;
  log(red(`Removing ${target} from the supervisor...`));
  if (!(await deleteProcess(target))) log(gray(`${target} was not registered.`));
}

/**
 * Stops every Loopar process AND the supervisor itself (<project>/.loopar/).
 * The next start brings up a fresh supervisor; the boot service leaves it down.
 */
export async function kill() {
  log(red(`Stopping the Loopar supervisor of ${projectName}`));
  if (!(await killDaemon())) log(gray('The supervisor was not running.'));
}

/** Last lines of a process' logs (stdout and stderr), then follow them. */
export async function logs(target?, extra?) {
  let name = target;
  let lines = 100;

  if (target && /^-+lines$/.test(target)) {
    lines = parseInt(extra, 10) || lines;
    name = null;
  } else if (extra && /^-+lines$/.test(extra)) {
    // `bun loopar logs <proc> --lines N` puts N in argv[5]; index.js forwards it as `lines`
    lines = parseInt(process.argv[5], 10) || lines;
  }

  name = name || CORE_PROCESS_NAME;
  const { out, err } = logPaths(name);
  const files = [out, err].filter((f) => fs.existsSync(f));
  if (!files.length) {
    log(gray(`No logs for ${name} yet.`));
    return;
  }
  log(cyan(`Showing logs for ${name}... (Ctrl+C to quit)\n`));
  const tail = spawn('tail', ['-n', String(lines), '-F', ...files], { stdio: 'inherit' });
  await new Promise((res) => tail.on('close', res));
}

/** Run a script of this repo in this terminal; its exit code is ours. */
function pass(args: string[]) {
  const { exitCode } = Bun.spawnSync([process.execPath, ...args], { cwd: projectPath, env: process.env, stdio: ['inherit', 'inherit', 'inherit'] });
  process.exit(exitCode ?? 1);
}

function usage(text: string): never {
  console.error(red(`\nUsage: ${text}\n`));
  process.exit(1);
}

/**
 * `bun loopar build` → a new release, made live (the same as `bun run build`).
 *   --force    even if an installed app doesn't load with this code
 *   status     does the code need a build, or is a restart enough?
 *   watch      keep build/staging fresh in the background
 *   activate   make build/staging the live release
 *   report     what the first load of a page downloads
 */
export async function build(what?: string, ...args: string[]) {
  if (!what || what === '--force') {
    if (what) process.env.LOOPAR_FORCE_BUILD = '1';
    return pass(['run', 'build']);
  }
  if (what === 'status') return pass(['bin/build/status.ts', ...args]);
  if (what === 'watch') return watch();
  if (what === 'activate') return pass(['bin/build/activate-staging.ts']);
  if (what === 'report') return pass(['bin/build/bundle-report.ts', ...args]);
  usage('bun loopar build [--force | status | watch | activate | report]');
}

/** `bun loopar generate <i18n | globals>` → files of the repo written from its code. */
export function generate(what?: string, ...args: string[]) {
  if (what === 'i18n') return pass(['packages/loopar/bin/i18n/extract.ts', ...args]);
  if (what === 'globals') return pass(['packages/loopar/bin/types/globals.ts']);
  usage('bun loopar generate <i18n <app|framework> <lang> [--prune] | globals>');
}

/** `bun loopar user <reset-password | reset-2fa>` → the way back in for someone locked out. */
export function user(what?: string, tenant?: string, who?: string) {
  if (what === 'reset-password') return adminReset(tenant, who);
  if (what === 'reset-2fa') return mfaReset(tenant, who);
  usage('bun loopar user <reset-password <tenant> [email] | reset-2fa <tenant> <user>>');
}

async function watch() {
  log(cyan('Starting build-watch under the supervisor...'));
  const ok = await startProcess({
    name: 'build-watch',
    script: 'bin/build/watch.ts',
    cwd: projectPath,
    autorestart: true,
    env: { NODE_ENV: 'production' },
  });
  if (ok) {
    log(green('build-watch online — build/staging/ rebuilds on every source edit.'));
    log(gray('Logs: bun loopar logs build-watch · Stop: bun loopar stop build-watch · Deploy snapshot: bun loopar build activate'));
  }
}

/**
 * `bun loopar supervisor` → is the supervisor running, and does systemd / launchd
 * keep it alive? `install` hands it over to them, `uninstall` takes it back
 * (packages/loopar/bin/supervisor/service-setup.ts).
 */
export async function supervisor(verb?: string) {
  if (verb && verb !== 'install' && verb !== 'uninstall') {
    console.error(red(`\n❌ Unknown: supervisor ${verb}`) + gray('  (bun loopar supervisor [install | uninstall])\n'));
    process.exit(1);
  }
  if (verb) {
    const { installService, uninstallService } = await import('loopar/bin/supervisor/service-setup');
    const step = (m: string) => log(gray(`   ${m}`));
    try {
      if (verb === 'install') {
        const result = await installService({ log: step });
        log(green(`✅ ${{ installed: 'Installed.', updated: 'Updated.', already: 'Already installed.' }[result]}`));
      } else if (await uninstallService({ log: step })) log(green('✅ Uninstalled. The server keeps running, on its own.'));
      else log(gray('It was not installed.'));
    } catch (e) {
      console.error(red(`❌ ${(e as Error).message}`));
      process.exit(1);
    }
  }

  const [{ serviceStatus, serviceSummary }, { coreEnv }, stats] = await Promise.all([
    import('loopar/bin/supervisor/service'), import('loopar/core/config/core-config'), processStats(),
  ]);
  const service = await serviceStatus();
  const boot = serviceSummary(service, { daemonPid: stats?.daemon.pid ?? null, production: coreEnv() === 'production' });
  const core = stats?.processes.find((p) => p.name === CORE_PROCESS_NAME);
  const dot = (ok: boolean) => (ok ? green('●') : red('✖'));
  log(`\n  Supervisor  ${dot(!!stats)} ${stats ? `running · pid ${stats.daemon.pid}` : 'not running'}`);
  log(`  Core        ${dot(core?.status === 'online')} ${core?.status ?? 'not running'}${core?.pid ? ` · pid ${core.pid}` : ''}`);
  log(`  Boot        ${{ ok: green('●'), warn: yellow('⚠'), off: gray('○') }[boot.level]} ${boot.text}\n`);
  if (boot.level === 'warn' && service.manager && !service.foreign && verb !== 'install') log(gray('  bun loopar supervisor install\n'));
}

/**
 * `bun loopar user reset-2fa <tenant> <user>` → turn 2FA off for a user (name or email)
 * who lost the phone AND the recovery codes. The way back in for the
 * Administrator, who has nobody above to reset it from the desk.
 */
async function mfaReset(tenantName?, userName?) {
  if (!tenantName || !userName) {
    log(red('\nUsage: bun loopar user reset-2fa <tenant> <user>\n'));
    process.exit(1);
  }

  const { tenants } = await import('loopar/bin/tenant/tenant-builder');
  if (!tenants().some(t => t.name === tenantName)) {
    log(red(`\n❌ Unknown tenant: ${tenantName}\n`));
    process.exit(1);
  }

  const { loopar, getOrCreateTenantInstance, requestContext } = await import('loopar');
  const { resetMfa } = await import('../../apps/loopar/modules/auth/controllers/auth/mfa.ts');

  await getOrCreateTenantInstance(tenantName);
  const name = await requestContext.run({ tenant: { name: tenantName } }, async () => {
    const row = await loopar.db.query('User')
      .where({ name: userName }).orWhere({ email: userName })
      .select('name').first();
    if (!row) return null;
    await resetMfa(row.name);
    return row.name;
  });

  if (!name) {
    log(red(`\n❌ No user "${userName}" on tenant "${tenantName}".\n`));
    process.exit(1);
  }

  log(green(`\n✅ Two-factor authentication reset for "${name}" on "${tenantName}".\n`));
  process.exit(0);
}

/**
 * `bun loopar user reset-password <tenant> [email]` → create the Administrator, or give it a
 * new random password. The way back in for a tenant whose install broke after
 * the tables but before the Administrator, and for a forgotten Administrator
 * password. The password is printed once and flagged must-change.
 */
async function adminReset(tenantName?, email?) {
  if (!tenantName) {
    log(red('\nUsage: bun loopar user reset-password <tenant> [email]\n'));
    process.exit(1);
  }

  const { tenants } = await import('loopar/bin/tenant/tenant-builder');
  if (!tenants().some(t => t.name === tenantName)) {
    log(red(`\n❌ Unknown tenant: ${tenantName}\n`));
    process.exit(1);
  }

  const { loopar, getOrCreateTenantInstance, requestContext } = await import('loopar');
  const { default: Installer } = await import('../../apps/loopar/installer.ts');
  const crypto = await import('node:crypto');

  await getOrCreateTenantInstance(tenantName);
  const result = await requestContext.run({ tenant: { name: tenantName } }, async () => {
    if (!loopar.DBInitialized || !(await loopar.db.hasTable('User'))) {
      return { error: 'the tenant has no installed database. Run the install wizard instead.' };
    }

    const existing = await loopar.db.query('User')
      .where({ name: 'Administrator' }).select('email').first();
    const adminEmail = email || existing?.email;
    if (!adminEmail) {
      return { error: 'there is no Administrator yet, pass its email: bun loopar user reset-password <tenant> <email>' };
    }

    const password = crypto.randomBytes(15).toString('base64url') + 'aA1!';
    const installer = new Installer({
      email: adminEmail,
      admin_password: password,
      confirm_password: password,
    });
    installer._autoGeneratedPassword = true;
    await installer.insertAdministratorUser();

    return { created: !existing, email: adminEmail, password };
  });

  if (result.error) {
    log(red(`\n❌ ${tenantName}: ${result.error}\n`));
    process.exit(1);
  }

  log(green(`\n✅ Administrator ${result.created ? 'created' : 'password reset'} on "${tenantName}" (${result.email}).`));
  log(white('   Temporary password: ') + cyan(result.password));
  log(gray('   It is shown only now; the desk asks to change it after signing in.'));
  log(gray('   Restart the core (bun loopar restart) so a running server sees the tenant as installed.\n'));
  process.exit(0);
}

/**
 * `bun loopar integrity <tenant> [--fix-empty] [--sync] [--json]` → what in the
 * tenant's data breaks referential integrity (read only): connections to
 * missing records, orphan child rows, '' connections, duplicate names.
 *   --fix-empty  store '' connections as NULL
 *   --sync       reconcile the database foreign keys (PostgreSQL/MySQL)
 */
export async function integrity(tenantName?, argv = []) {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  if (!tenantName || tenantName.startsWith('--')) {
    log(red('\nUsage: bun loopar integrity <tenant> [--fix-empty] [--sync] [--json]\n'));
    process.exit(1);
  }

  const { tenants } = await import('loopar/bin/tenant/tenant-builder');
  if (!tenants().some(t => t.name === tenantName)) {
    log(red(`\n❌ Unknown tenant: ${tenantName}\n`));
    process.exit(1);
  }

  const { loopar, getOrCreateTenantInstance, requestContext, integrityMode } = await import('loopar');
  const { integrityReport, fixEmptyConnections } = await import('../../packages/loopar/core/document/integrity-report.ts');
  const { syncForeignKeys, supportsForeignKeys } = await import('../../packages/loopar/core/document/foreign-keys.ts');

  await getOrCreateTenantInstance(tenantName);
  const out = await requestContext.run({ tenant: { name: tenantName } }, async () => {
    const fixed = flags.has('--fix-empty') ? await fixEmptyConnections() : null;
    const report = await integrityReport();
    const keys = flags.has('--sync') ? await syncForeignKeys(loopar.db) : null;
    return { mode: integrityMode(tenantName), dialect: loopar.db.dialect, foreignKeys: supportsForeignKeys(loopar.db), fixed, report, keys };
  });

  if (flags.has('--json')) {
    log(JSON.stringify(out, null, 2));
    process.exit(out.report.total ? 2 : 0);
  }

  const { report } = out;
  log(cyan(`\nIntegrity of "${tenantName}"`) + gray(`  (${out.dialect}, mode ${out.mode}${out.foreignKeys ? '' : ', no database foreign keys on this engine'})`));
  if (out.fixed !== null) log(green(`  ${out.fixed} empty connection(s) stored as NULL`));

  const section = (title?, items?, line?) => {
    if (!items.length) return;
    log(yellow(`\n${title}`));
    for (const item of items) log('  ' + line(item));
  };
  section('Connections to missing records', report.orphans, (o) =>
    `${o.entity}.${o.field} → ${o.target}: ${o.count}${o.softDeleted ? ` (${o.softDeleted} to deleted records)` : ''}` +
    gray(`  e.g. ${o.sample.slice(0, 3).map((s) => `${s.name}=${s.value}`).join(', ')}`));
  section('Child rows without parent', report.children, (c) => `${c.child} (in ${c.parent}): ${c.count}` + gray(`  e.g. ${c.sample.slice(0, 3).join(', ')}`));
  section("Connections stored as '' (fix with --fix-empty)", report.empty, (e) => `${e.entity}.${e.field}: ${e.count}`);
  section('Duplicate names (no UNIQUE(name) possible)', report.duplicates, (d) => `${d.entity}: ${d.count}` + gray(`  e.g. ${d.sample.slice(0, 3).join(', ')}`));

  if (out.keys) {
    const k = out.keys;
    log(cyan(`\nForeign keys`) + gray(k.skipped ? '  (not supported on this engine)' : `  ${k.created.length} created, ${k.dropped.length} dropped, ${k.kept.length} kept`));
    for (const i of k.issues) log(red(`  ✗ ${i.name}: ${i.problem}`));
  }

  log(report.total ? yellow(`\n${report.total} issue(s).\n`) : green('\n✅ No integrity issues.\n'));
  process.exit(report.total ? 2 : 0);
}

/** One line per command, by what it is about. The TUI's console shows it too. */
const HELP: [group: string, commands: [command: string, what: string][]][] = [
  ['Server', [
    ['serve', 'start it without the TUI (already running: reload)'],
    ['prod | dev', 'serve the build | the source, and start'],
    ['stop [process | --all]', 'stop the core, a process, or everything'],
    ['restart', 'restart the core (reads config/core.json again)'],
    ['logs [process]', 'follow the logs'],
    ['supervisor [install | uninstall]', 'its state; have the system keep it running'],
    ['delete [process]', 'forget a process'],
  ]],
  ['Tenants', [
    ['tenant [list]', 'every tenant'],
    ['tenant <on | off> <name>', 'serve it, or not'],
    ['tenant <grant | revoke> <name>', 'may it manage the others?'],
    ['backup [create | list | restore | delete]', 'backups (alone: the last of each)'],
    ['integrity <tenant> [--fix-empty] [--sync]', 'broken links in its data'],
  ]],
  ['Users', [
    ['user reset-password <tenant> [email]', 'the Administrator, with a new password'],
    ['user reset-2fa <tenant> <user>', 'lost the phone and the recovery codes'],
  ]],
  ['HTTPS', [
    ['certs [renew <domain> | email <address>]', 'certificates'],
  ]],
  ['Build', [
    ['build', 'a new release, made live'],
    ['verify', 'does every installed app load with the code on disk?'],
    ['build status', 'does the code need a build, or is a restart enough?'],
    ['build watch', 'keep build/staging fresh in the background'],
    ['build activate', 'make build/staging the live release'],
    ['build report', 'what the first page load downloads'],
  ]],
  ['Framework', [
    ['generate i18n <app> <lang>', 'new texts into the dictionary'],
    ['generate globals', 'types of the elements (after adding one)'],
  ]],
];

export function help() {
  log(`\n${bold('bun loopar')} ${cyan('<command>')}\n`);
  const width = Math.max(...HELP.flatMap(([, commands]) => commands.map(([command]) => command.length))) + 2;
  for (const [group, commands] of HELP) {
    log(white(`${group}:`));
    for (const [command, what] of commands) log(`  ${cyan(command.padEnd(width))}${gray(what)}`);
    log();
  }
  log(gray('Also: bun start (the TUI) · bun run test · bun run check\n'));
}
