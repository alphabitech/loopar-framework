/**
 * The releases a build leaves under build/releases/<tag>/ and the `dist`
 * symlink that says which one is live — shared by the build's last step
 * (bin/build/activate.ts) and the TUI's rollback.
 *
 * Switching is one rename(2) of a fresh symlink over `dist`: there is no
 * moment without a `dist`. The running core keeps the release it loaded
 * until it restarts.
 */
import fs from 'fs';
import path from 'path';

export const releasesDir = (root: string) => path.join(root, 'build', 'releases');

/** "2026-12-15_03-43-06" (UTC, the build's start) → ms, or null for a name that isn't a tag. */
export function tagTime(tag?: string | null): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})$/.exec(tag || '');
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

/** The live release's tag (what `dist` points to), or null. */
export function liveRelease(root: string): string | null {
  try { return path.basename(fs.readlinkSync(path.join(root, 'dist'))); } catch { return null; }
}

export interface Release {
  tag: string;
  /** When it was built (ms). */
  at: number | null;
  live: boolean;
}

/** Every complete release, newest first. A release is complete once its server bundle is there. */
export function listReleases(root: string): Release[] {
  const live = liveRelease(root);
  let names: string[] = [];
  try { names = fs.readdirSync(releasesDir(root)); } catch { return []; }
  return names
    .filter((n) => tagTime(n) !== null)
    .filter((n) => fs.existsSync(path.join(releasesDir(root), n, 'server', 'entry-server.js')))
    .sort()
    .reverse()
    .map((tag) => ({ tag, at: tagTime(tag), live: tag === live }));
}

/**
 * Make `tag` the live release: `dist` → build/releases/<tag>, atomically.
 * The caller restarts the core so it loads it.
 */
export function activateRelease(root: string, tag: string, { log = (_m: string) => {} } = {}) {
  const target = path.join(releasesDir(root), tag);
  if (!fs.existsSync(target)) throw new Error(`release ${tag} not found in build/releases`);
  const distPath = path.join(root, 'dist');
  const tmpLink = path.join(root, '.dist.swap');
  try { fs.unlinkSync(tmpLink); } catch { /* none left over */ }
  fs.symlinkSync(path.join('build', 'releases', tag), tmpLink, 'dir'); // relative: the project can move

  // First swap of an install whose dist/ is still a real folder: rename(2)
  // can't replace a directory with a symlink, so it moves aside first.
  const existing = fs.lstatSync(distPath, { throwIfNoEntry: false });
  if (existing && existing.isDirectory() && !existing.isSymbolicLink()) {
    log('⚠️  Legacy dist/ detected (real directory). Moving aside…');
    fs.renameSync(distPath, path.join(releasesDir(root), `_legacy_${tag}`));
  }
  fs.renameSync(tmpLink, distPath);
  log(`🔗 dist → build/releases/${tag}`);
}
