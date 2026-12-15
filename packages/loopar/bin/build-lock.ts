/**
 * One build at a time, whoever starts it (the console, the TUI, the App
 * Manager): two builds would write the same .release-tag and race on `dist`.
 *
 * The lock is `.loopar/build.lock`, taken by the first step (prepare.ts) for
 * the process that runs the whole chain (`bun run build`, the parent of each
 * step) and dropped by the last one (activate.ts). A build that fails or is
 * stopped half way leaves it behind, but its process is gone: a lock whose
 * process no longer runs is stale and ignored.
 */
import fs from 'fs';
import path from 'pathe';

export interface BuildLock {
  pid: number;
  startedAt: number;
  tag: string | null;
  /** Who asked for it (BUILD_INITIATOR: tui, app-manager, a user…), when known. */
  initiator: string | null;
}

export const buildLockFile = (root: string) => path.join(root, '.loopar', 'build.lock');

function isAlive(pid: number) {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

/** The running build's lock, or null (none, or a stale one). */
export function readBuildLock(root: string): BuildLock | null {
  try {
    const lock = JSON.parse(fs.readFileSync(buildLockFile(root), 'utf8')) as BuildLock;
    return lock?.pid && isAlive(lock.pid) ? lock : null;
  } catch {
    return null;
  }
}

/**
 * Take the lock for `pid` (the build chain). Throws when another live build
 * holds it. Re-taking it from the same chain is fine.
 */
export function acquireBuildLock(root: string, { pid, tag = null, initiator = null }: { pid: number; tag?: string | null; initiator?: string | null }) {
  const held = readBuildLock(root);
  if (held && held.pid !== pid) {
    const secs = Math.round((Date.now() - held.startedAt) / 1000);
    throw new Error(`another build is running (pid ${held.pid}${held.initiator ? `, started from ${held.initiator}` : ''}, ${secs}s ago)`);
  }
  const file = buildLockFile(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lock: BuildLock = { pid, startedAt: held?.startedAt ?? Date.now(), tag, initiator };
  fs.writeFileSync(file, JSON.stringify(lock), 'utf8');
  return lock;
}

/** Drop the lock (the build is live, or gave up). */
export function releaseBuildLock(root: string) {
  try { fs.unlinkSync(buildLockFile(root)); } catch { /* gone */ }
}
