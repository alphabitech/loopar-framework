/**
 * Build step 3/3 — Activate the staged release.
 *
 *   1. Atomically swap `dist` → `build/releases/<tag>` via rename(2).
 *      The running core keeps serving the OLD bundle until it restarts — its
 *      ESM module cache still holds the previous dist/server/entry-server.js.
 *      Static file lookups (main.html, client assets) flip instantly because
 *      they're resolved per request.
 *
 *   2. Reload the core process (restartCoreProcess). On a Linux server the
 *      supervisor boots the new core beside the old one (shared port), waits
 *      until it is ready — it loads the new SSR bundle from scratch — then
 *      drains the old one: no gap. Elsewhere it is a brief restart.
 *
 *   2b. Before that reload, clear what the App Manager recorded as waiting for
 *      a build (config/build-pending.json) up to when this build started.
 *
 *   3. Prune old releases.
 *      Keep the last N timestamped releases so rollback is just
 *      `ln -sfn build/releases/<previous> dist && bun run restart`.
 */
import fs from 'fs';
import path from 'pathe';
import { ROOT, RELEASES_DIR, readTag, clearTag, tagTime } from './lib/release.ts';
import { clearBuildPending } from 'loopar/bin/build-pending';
import { releaseBuildLock } from 'loopar/bin/build-lock';
import { CORE_PROCESS_NAME, coreProcessStatus, restartCoreProcess } from 'loopar/bin/process-manager';

// Current + 2 previous: rollback targets AND the source of hashed chunks for
// tabs still running an older client (core/server/build-info.js).
const KEEP_RELEASES = 3;

const tag = readTag({ requiredBy: 'activate' });

const releaseTarget = `build/releases/${tag}`;      // relative — symlink stays portable
const distPath = path.join(ROOT, 'dist');
const tmpLink = path.join(ROOT, '.dist.swap');

// Clean any leftover from a prior interrupted run
try { fs.unlinkSync(tmpLink); } catch (_) { /* ignore */ }

fs.symlinkSync(releaseTarget, tmpLink, 'dir');

const existing = fs.lstatSync(distPath, { throwIfNoEntry: false });
if (existing && existing.isDirectory() && !existing.isSymbolicLink()) {
  // First migration from the old layout: dist/ is a real folder, not a
  // symlink. rename(2) cannot replace a non-empty directory with a symlink,
  // so we move the legacy dist aside first. After this run, dist is always
  // a symlink and future swaps are a single atomic rename.
  console.log('⚠️  Legacy dist/ detected (real directory). Moving aside…');
  fs.renameSync(distPath, path.join(RELEASES_DIR, `_legacy_${tag}`));
}

// Atomic on POSIX — replaces the existing symlink (or creates fresh) in a
// single syscall. No window where `dist` is missing.
fs.renameSync(tmpLink, distPath);
console.log(`🔗 dist → ${releaseTarget}`);

// The release is live: what was waiting for a build before this one started
// is in it. Done here, before the reload — the core that queued this build
// (App Manager) is restarted by it and never sees the build end. The tag has
// second precision: floor to its second so an entry from that same second stays.
const startedAt = tagTime(tag);
if (startedAt !== null) clearBuildPending(ROOT, startedAt - 1);
// The release is in place: another build may start (the reload below is the supervisor's).
releaseBuildLock(ROOT);

try {
  const status = await coreProcessStatus();
  if (status === 'online') {
    if (await restartCoreProcess()) console.log(`♻️  core (${CORE_PROCESS_NAME}) reloaded`);
  } else {
    console.log(`⏭  core (${status}) — not online; start it with \`bun run start\``);
  }
} catch (err) {
  console.error(`❌ core restart failed: ${err.message || err}`);
}

const allReleases = fs.readdirSync(RELEASES_DIR)
  .filter(name => name !== tag && !name.startsWith('_legacy_'))
  .sort() // ISO timestamps sort chronologically
  .reverse(); // newest first

const toKeep = allReleases.slice(0, KEEP_RELEASES - 1); // newest N-1 prior + current = N total
const toPrune = allReleases.slice(KEEP_RELEASES - 1);

for (const old of toPrune) {
  fs.rmSync(path.join(RELEASES_DIR, old), { recursive: true, force: true });
  console.log(`🗑  pruned build/releases/${old}`);
}

if (toKeep.length > 0) {
  console.log(`\n   kept for rollback: ${toKeep.join(', ')}`);
}

clearTag();

console.log(`\n✅ Deploy ${tag} activated\n`);
