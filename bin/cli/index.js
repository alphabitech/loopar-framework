#!/usr/bin/env bun

/**
 * Loopar CLI — `bun loopar <command>`: everything about a Loopar server that
 * isn't its code. package.json keeps only what any project has (start, build,
 * test, check); a new command goes here, in its group (see help).
 */
import '../../packages/loopar/bin/check-runtime.js';
import { existsSync } from 'fs';
import { spawnSync, execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const [, , command, siteName, extraArg] = process.argv;

// ─── `start` / `tui` → the interactive manager (the local entrypoint) ───────
if (command === 'start') {
  if (process.stdout.isTTY && process.stdin.isTTY) {
    if (!existsSync('sites/dev/config.json')) {
      const ensure = fileURLToPath(new URL('../setup/ensure-site.ts', import.meta.url));
      try { execFileSync(process.execPath, [ensure], { stdio: 'inherit' }); } catch (_) { /* TUI still opens */ }
    }
    const tui = fileURLToPath(new URL('../../packages/tui/src/index.js', import.meta.url));
    const { status } = spawnSync(process.execPath, [tui], { stdio: 'inherit' });
    process.exit(status ?? 0);
  }
  console.error('No interactive terminal — cannot open the TUI. Use `serve` for a headless boot.');
  process.exit(1);
}

const c = await import('./commands.ts');

const rest = process.argv.slice(3);

const registry = {
  // Server
  serve:   () => c.host(),
  dev:     () => c.dev(),
  prod:    () => c.prod(),
  stop:    () => (rest.includes('--all') ? c.kill() : c.stop(siteName)),
  restart: () => c.restart(...rest), // [--force]
  logs:    () => c.logs(siteName, extraArg),
  supervisor: () => c.supervisor(siteName), // [install | uninstall]
  delete:  () => c.del(siteName),
  // Tenants
  tenant:  () => c.tenantCmd(siteName, extraArg), // on | off | grant | revoke | list [name]
  backup:  async () => (await import('./backup.ts')).backupCmd(rest),
  integrity: () => c.integrity(siteName, rest.slice(1)), // <tenant> [--fix-empty] [--sync] [--json]
  user:    () => c.user(...rest), // reset-password <tenant> [email] | reset-2fa <tenant> <user>
  certs:   async () => (await import('./certs.ts')).certsCmd(rest), // [renew <domain> | email <address>]
  // Code
  verify:   () => c.verify(),
  build:    () => c.build(...rest), // [--force | status | watch | activate | report]
  generate: () => c.generate(...rest), // i18n | globals
  help:    () => c.help(),
};

const name = (!command || command === '--help' || command === '-h') ? 'help' : command;
const run = registry[name];

if (!run) {
  console.error(`\n❌ Unknown command: ${command}\n`);
  c.help();
  process.exit(1);
}

await run();
