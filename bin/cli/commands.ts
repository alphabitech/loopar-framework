import os from 'os';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { $ } from 'bun';
import { fileURLToPath } from 'url';
import chalk from 'chalk';
import {
  startProcess,
  startCoreProcess,
  ensureCoreProcess,
  restartCoreProcess,
  stopProcess,
  deleteProcess,
  killDaemon,
  saveProcesses,
  corePort,
  projectName,
  projectPath,
  describeProcess,
  CORE_PROCESS_NAME,
  PM2_BIN,
} from 'loopar/bin/process-manager';
const {yellow, green, cyan, red, gray, white} = chalk;
const log = console.log;

/**
 * `bun run serve` → boot THE core (the generator).
 *
 * One tenant-less process serves every tenant in-process. pm2 (the project's
 * own, running on Bun — loopar/bin/process-manager) keeps it running.
 * Caddy routes ALL tenant domains to the core port via one catch-all route.
 *
 */
export async function host() {
  const [{ routingTable }, { default: CaddyManager }] = await Promise.all([
    import('loopar/bin/tenant/tenant-builder'),
    import('loopar/bin/tenant/caddy-manager'),
  ]);

  await $`${process.execPath} bin/setup/ensure-site.ts`.quiet().nothrow();

  // Stopped → start. Online → graceful reload (picks up a git pull or a
  // config/core.json change without dropping requests). Never a hard
  // restart of a live core — see startCoreProcess.
  const ok = await ensureCoreProcess();
  if (!ok) {
    // We still (re)apply the Caddy config below: a genuine start failure just
    // points Caddy at a not-yet-up upstream (502 until it boots).
    console.warn(yellow(`⚠️  Core start/reload reported a failure — re-applying Caddy config anyway.`));
  }

  const { caddyEnabled } = await import('loopar/core/config/core-config');
  if (!caddyEnabled()) {
    log(gray('Caddy disabled (config/core.json caddy.enabled = false) — routes left untouched.'));
  } else {
    try {
      const port = corePort();
      const { domains, redirects } = routingTable();

      if (port && domains.length) {
        const caddy = new CaddyManager();
        await caddy.ensureReady();
        await caddy.registerHostCatchAll(port, domains, redirects);
      }
    } catch (err) {
      console.warn(yellow(`⚠️  Caddy host route not configured: ${err.message}`));
    }
  }

  log(green(`\n✅ Core is up. Turn tenants On to serve them:  bun run tenant on <name>\n`));
}

/**
 * `bun run dev`  → set config/core.json nodeEnv=development, then boot the core.
 * `bun run prod` → same but production (see prod below).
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
 * `bun run prod` → set config/core.json nodeEnv=production, then boot the core.
 * Production serves the prebuilt dist and uses cluster mode. Refuses when no
 * build exists — run `bun run build` first (or `bun run dev` to develop).
 */
export async function prod() {
  const [{ setCoreMode }, { distIsReady }] = await Promise.all([
    import('loopar/core/config/core-config'),
    import('loopar/core/server/runtime-mode'),
  ]);
  if (!distIsReady()) {
    console.error(red('❌ No production build found in dist/.'));
    console.error(gray('   Run `bun run build` first (or `bun run dev` to run in development).'));
    process.exit(1);
  }
  setCoreMode('production');
  log(yellow('Core mode → production (prebuilt dist / cluster)'));
  await host();
}

/**
 * `bun run tenant <on|off|list> [name]` — the switchboard for the core.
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
    log(chalk.bold('\nTenants:\n'));
    for (const r of rows) {
      const dot = r.status === 'suspended' ? red('●') : green('●');
      const cp = r.controlPlane ? cyan(' ◆ control plane') : '';
      log(`  ${dot} ${r.name.padEnd(20)} ${gray(r.status.padEnd(10))} ${gray(r.domain)}${cp}`);
    }
    log('');
    return;
  }

  if (!name) {
    console.error(red(`Usage: bun run tenant ${action} <name>`));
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

export async function restart() {
  await restartCoreProcess();
}

/**
 * Remove a process from pm2 — the core by default, or a named helper.
 * sites/ folders stay on disk (a tenant is config, not a process).
 */
export async function del(name?) {
  const target = name || CORE_PROCESS_NAME;
  log(red(`Removing ${target} from pm2...`));
  if (!(await deleteProcess(target))) log(gray(`${target} was not registered.`));
}

/**
 * Stops every Loopar process AND the project's pm2 daemon (<project>/.pm2/).
 * The next start brings up a fresh daemon.
 */
export async function kill() {
  log(red(`Stopping the pm2 daemon of ${projectName} (${process.env.PM2_HOME})`));
  if (!(await killDaemon())) log(gray('The daemon was not running.'));
}

/** Last lines of a process' logs (stdout and stderr), then follow them. */
export async function logs(target?, extra?) {
  let name = target;
  let lines = 100;

  if (target && /^-+lines$/.test(target)) {
    lines = parseInt(extra, 10) || lines;
    name = null;
  } else if (extra && /^-+lines$/.test(extra)) {
    // `bun run logs <proc> --lines N` puts N in argv[5]; index.js forwards it as `lines`
    lines = parseInt(process.argv[5], 10) || lines;
  }

  name = name || CORE_PROCESS_NAME;
  const proc = await describeProcess(name);
  const files = [proc?.out, proc?.err].filter((f) => f && fs.existsSync(f));
  if (!files.length) {
    log(gray(`No logs for ${name} yet.`));
    return;
  }
  log(cyan(`Showing logs for ${name}... (Ctrl+C to quit)\n`));
  const tail = spawn('tail', ['-n', String(lines), '-F', ...files], { stdio: 'inherit' });
  await new Promise((res) => tail.on('close', res));
}

export async function watch() {
  log(cyan('Starting build-watch under pm2...'));
  const ok = await startProcess({
    name: 'build-watch',
    script: 'bin/build/watch.ts',
    cwd: projectPath,
    autorestart: true,
    max_memory_restart: '1G',
    env: { NODE_ENV: 'production' },
  });
  if (ok) {
    log(green('build-watch online — build/staging/ rebuilds on every source edit.'));
    log(gray('Logs: bun run logs build-watch · Stop: bun run stop build-watch · Deploy snapshot: bun run activate'));
  }
}

/**
 * Start Loopar on boot: save the running processes (`pm2 save`), then
 * register a boot service (systemd on Linux, launchd on macOS) that runs
 * `pm2 resurrect` WITH BUN. `pm2 startup` is not used: its unit calls pm2's
 * CLI, whose file starts with `#!/usr/bin/env node`, and Loopar has no Node.
 */
export async function startup() {
  const user = os.userInfo().username;
  const home = os.homedir();
  const bun = process.execPath;
  const pm2Home = process.env.PM2_HOME;
  const service = `loopar-${projectName}`.replace(/[^A-Za-z0-9_.-]/g, '-');

  log(cyan('\n📋 Loopar startup setup\n'));
  log(gray(`Project  = ${projectPath}`));
  log(gray(`PM2_HOME = ${pm2Home}`));
  log(gray(`User     = ${user}`));
  log(gray(`Runtime  = ${bun}\n`));

  if (user === 'root') {
    console.error(red('❌ Run this as your normal user, NOT with sudo.'));
    console.error(red('   A root-owned pm2 makes every project file root-owned.\n'));
    process.exit(1);
  }

  log(cyan('Step 1: saving the running processes (pm2 save)...\n'));
  let saved;
  try { saved = await saveProcesses(); }
  catch (e) {
    console.error(red(`\n❌ Could not save the process list: ${e.message}. Start the core first: bun run serve\n`));
    process.exit(1);
  }
  log(gray(`   saved: ${saved.length ? saved.join(', ') : '(none — start the core first: bun run serve)'}`));

  log(cyan('\nStep 2: boot service...\n'));
  if (process.platform === 'darwin') {
    const label = `build.loopar.${service}`;
    const plist = path.join(home, 'Library', 'LaunchAgents', `${label}.plist`);
    fs.mkdirSync(path.dirname(plist), { recursive: true });
    fs.writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key>
  <array><string>${bun}</string><string>${PM2_BIN}</string><string>resurrect</string></array>
  <key>WorkingDirectory</key><string>${projectPath}</string>
  <key>EnvironmentVariables</key>
  <dict><key>PM2_HOME</key><string>${pm2Home}</string></dict>
  <key>RunAtLoad</key><true/>
  <!-- resurrect starts pm2's daemon and exits: the daemon must outlive it. -->
  <key>AbandonProcessGroup</key><true/>
</dict>
</plist>
`);
    log(gray(`   wrote ${plist}`));
    log(yellow('\nRun (no sudo):'));
    log(cyan(`  launchctl bootstrap gui/$(id -u) ${plist}\n`));
    log(gray('Remove auto-start later:'));
    log(cyan(`  launchctl bootout gui/$(id -u)/${label} && rm ${plist}\n`));
  } else {
    const unitFile = path.join(pm2Home, `${service}.service`);
    fs.writeFileSync(unitFile, `[Unit]
Description=Loopar (${projectName}) — pm2 on Bun
After=network.target

[Service]
Type=forking
User=${user}
WorkingDirectory=${projectPath}
Environment=PM2_HOME=${pm2Home}
PIDFile=${pm2Home}/pm2.pid
ExecStart=${bun} ${PM2_BIN} resurrect
ExecReload=${bun} ${PM2_BIN} reload all
ExecStop=${bun} ${PM2_BIN} kill
Restart=on-failure

[Install]
WantedBy=multi-user.target
`);
    log(gray(`   wrote ${unitFile}`));
    log(yellow('\n⚠️  Run these as-is (the only commands that ever need sudo):'));
    log(cyan(`  sudo cp ${unitFile} /etc/systemd/system/${service}.service`));
    log(cyan(`  sudo systemctl daemon-reload && sudo systemctl enable ${service}\n`));
    log(gray('The service starts on the next boot. Remove auto-start later:'));
    log(cyan(`  sudo systemctl disable ${service} && sudo rm /etc/systemd/system/${service}.service\n`));
  }

  log(green(`✅ The processes running now come back on every reboot — owned by ${user}, not root.`));
  log(red('🚫 Never run bun, pm2 or loopar commands with sudo: project files would become root-owned.\n'));
}

/**
 * `bun run mfa-reset <tenant> <user>` → turn 2FA off for a user (name or email)
 * who lost the phone AND the recovery codes. The way back in for the
 * Administrator, who has nobody above to reset it from the desk.
 */
export async function mfaReset(tenantName?, userName?) {
  if (!tenantName || !userName) {
    log(red('\nUsage: bun run mfa-reset <tenant> <user>\n'));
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
 * `bun run admin-reset <tenant> [email]` → create the Administrator, or give it a
 * new random password. The way back in for a tenant whose install broke after
 * the tables but before the Administrator, and for a forgotten Administrator
 * password. The password is printed once and flagged must-change.
 */
export async function adminReset(tenantName?, email?) {
  if (!tenantName) {
    log(red('\nUsage: bun run admin-reset <tenant> [email]\n'));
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
      return { error: 'there is no Administrator yet, pass its email: bun run admin-reset <tenant> <email>' };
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
  log(gray('   Restart the core (bun run restart) so a running server sees the tenant as installed.\n'));
  process.exit(0);
}

/**
 * `bun run integrity <tenant> [--fix-empty] [--sync] [--json]` → what in the
 * tenant's data breaks referential integrity (read only): connections to
 * missing records, orphan child rows, '' connections, duplicate names.
 *   --fix-empty  store '' connections as NULL
 *   --sync       reconcile the database foreign keys (PostgreSQL/MySQL)
 */
export async function integrity(tenantName?, argv = []) {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  if (!tenantName || tenantName.startsWith('--')) {
    log(red('\nUsage: bun run integrity <tenant> [--fix-empty] [--sync] [--json]\n'));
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

export function help() {
  log(cyan('\nLoopar CLI\n'));
  log(white('Usage: ') + cyan('bun run <command> [siteName]') + gray('  (or: bun bin/cli/index.js <command>)\n'));
  log(white('Lifecycle:'));
  log(cyan('  start             ') + gray('Open the interactive tenant manager (TUI) — local entrypoint'));
  log(cyan('  serve             ') + gray('Headless boot of the core in the mode config/core.json says'));
  log(cyan('  prod              ') + gray('Set the core to production (guards a build exists) and boot'));
  log(cyan('  tenant <on|off|list> [name]') + gray('  Turn a tenant on/off or list them'));
  log(cyan('  tenant <grant|revoke> <name>') + gray('  Grant/revoke the control plane (Tenant Manager)'));
  log(cyan('  stop [proc]       ') + gray('Stop the core (or a named pm2 process, e.g. build-watch)'));
  log(cyan('  restart           ') + gray('Restart the core (re-reads config/core.json)'));
  log(cyan('  delete [proc]     ') + gray('Remove the core (or a named process) from pm2'));
  log(cyan('  kill              ') + gray('Stop every process AND the project pm2 daemon (clean slate)'));
  log();
  log(white('Inspection:'));
  log(cyan('  tui               ') + gray('Interactive tenant manager (same as bare start)'));
  log(cyan('  logs [proc]       ') + gray('Tail logs — all processes, or one named process'));
  log();
  log(white('Operations:'));
  log(cyan('  watch             ') + gray('Warm release builder → build/staging (stop: bun run stop build-watch)'));
  log(cyan('  startup           ') + gray('Start Loopar on boot (run once after first deploy)'));
  log(cyan('  mfa-reset <tenant> <user>') + gray('  Turn 2FA off for a user who lost the phone and recovery codes'));
  log(cyan('  admin-reset <tenant> [email]') + gray('  Create the Administrator or give it a new temporary password'));
  log(cyan('  backup [create|list|restore|delete]') + gray('  Tenant backups (bun run backup for details)'));
  log(cyan('  integrity <tenant> [--fix-empty] [--sync]') + gray('  Data integrity report; fix empty links; sync foreign keys'));
  log(cyan('  help              ') + gray('Show this message'));
  log();
  log(gray('dev/prod is a GLOBAL core switch (config/core.json → nodeEnv), toggled from'));
  log(gray('the TUI ([p]) or `bun run prod` — not a per-tenant or per-command mode.'));
  log(gray('\nAll commands operate on the project-local pm2 daemon (running on Bun) at:'));
  log(gray(`  ${process.env.PM2_HOME}\n`));
}
