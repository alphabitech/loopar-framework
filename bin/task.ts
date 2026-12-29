/**
 * One Bun command run as a process of Loopar's supervisor — how the TUI's
 * CODE section runs a build (`run build`), an install (`install`), the
 * type check (`run check`) or a CLI command from its console:
 *
 *   bun bin/task.ts <bun args…>          e.g. bun bin/task.ts run build
 *
 * It goes on when the terminal closes, its output lands in
 * .loopar/logs/<name>-out.log (both streams, in order, so it reads like the
 * console), and its exit code says how it ended. Stopping it (SIGINT/SIGTERM)
 * stops the whole command: it runs in its own process group.
 */
import '../packages/loopar/bin/bun-path.ts';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
if (!args.length) {
  console.error('usage: bun bin/task.ts <bun args…>');
  process.exit(2);
}

const env = { ...process.env, FORCE_COLOR: '0' } as Record<string, string | undefined>;
// A build needs NODE_ENV=production; an install must keep devDependencies.
if (args[0] === 'run' && args[1] === 'build') env.NODE_ENV = 'production';
else delete env.NODE_ENV;
// The command must not inherit the core's or a tenant's identity.
for (const k of ['TENANT_ID', 'TENANT_PATH', 'PORT', 'DOMAIN', 'HMR_PORT', 'LOOPAR_PROCESS_NAME', 'LOOPAR_LOG_OUT', 'LOOPAR_LOG_ERR']) delete env[k];

console.log(`▶  bun ${args.join(' ')}`);

const child = spawn(process.execPath, args, {
  cwd: process.cwd(),
  env: env as NodeJS.ProcessEnv,
  stdio: ['ignore', 'inherit', 'pipe'],
  detached: true, // its own process group: a stop reaches what it starts (vite, a check…)
});
child.stderr!.on('data', (chunk) => process.stdout.write(chunk));

// How it ended is the supervisor's line ("[supervisor] finished in 4s",
// "exited (code 2) after 9s", "stopped after 12s"): nothing more here.
let stopping = false;
const stop = (_signal: NodeJS.Signals) => {
  if (stopping || !child.pid) return;
  stopping = true;
  try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ }
  setTimeout(() => { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* gone */ } }, 5000).unref();
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));

child.on('exit', (code) => process.exit(code ?? 1));
