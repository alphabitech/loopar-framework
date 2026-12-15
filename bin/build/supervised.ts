/**
 * `bun run build` as a process of Loopar's supervisor (`loopar-build`), the
 * way the TUI starts a build: it keeps going when the terminal closes, its
 * output lands in .loopar/logs/loopar-build-out.log (the Logs tab shows it),
 * and its exit code says how it ended.
 *
 * Both of the build's streams go to stdout, in order, so its log reads like
 * the console. Stopping it (SIGINT/SIGTERM) stops the whole chain — the
 * build runs in its own process group. Stopping before the last step leaves
 * the live release untouched (prepare and vite only write build/releases).
 */
import { spawn } from 'node:child_process';

const env = { ...process.env, NODE_ENV: 'production', FORCE_COLOR: '0' } as Record<string, string | undefined>;
env.BUILD_INITIATOR ||= 'supervisor';
// The build must not inherit a tenant's or the core's identity.
for (const k of ['TENANT_ID', 'TENANT_PATH', 'PORT', 'DOMAIN', 'HMR_PORT', 'LOOPAR_PROCESS_NAME', 'LOOPAR_LOG_OUT', 'LOOPAR_LOG_ERR']) delete env[k];

const startedAt = Date.now();
console.log(`⚒  build started (${env.BUILD_INITIATOR})`);

const child = spawn(process.execPath, ['run', 'build'], {
  cwd: process.cwd(),
  env: env as NodeJS.ProcessEnv,
  stdio: ['ignore', 'inherit', 'pipe'],
  detached: true, // its own process group: a stop reaches vite too
});
child.stderr!.on('data', (chunk) => process.stdout.write(chunk));

let stopping = false;
const stop = (signal: NodeJS.Signals) => {
  if (stopping || !child.pid) return;
  stopping = true;
  console.log(`■  build stopped (${signal})`);
  try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ }
  setTimeout(() => { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* gone */ } }, 5000).unref();
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));

child.on('exit', (code, signal) => {
  const secs = Math.round((Date.now() - startedAt) / 1000);
  if (code === 0) console.log(`✅ build finished in ${secs}s`);
  else console.log(`❌ build ${stopping ? 'stopped' : 'failed'} after ${secs}s (${signal || `code ${code}`})`);
  process.exit(code ?? 1);
});
