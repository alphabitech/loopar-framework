/**
 * Which apps changed on disk since this core started.
 *
 * The core keeps the server code it loaded at boot (warm-boot.ts), so a pull
 * waits for a reload. Each repository's commit is noted at boot and compared
 * when asked: it doesn't matter who pulled, or from where.
 */
import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; } };

/** The commit a repository is at, read from its files (no git process per app). */
export function headCommit(dir: string): string | null {
  const git = path.join(dir, '.git');
  const head = read(path.join(git, 'HEAD'));
  const ref = /^ref: (.+)$/.exec(head)?.[1];
  if (!ref) return head || null;
  const loose = read(path.join(git, ...ref.split('/')));
  if (loose) return loose;
  return read(path.join(git, 'packed-refs')).split('\n').find((line) => line.endsWith(` ${ref}`))?.split(' ')[0] ?? null;
}

/** App (or "loopar", the framework) → the commit its code is at. */
export function codeCommits(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const add = (name: string, dir: string) => { const commit = headCommit(dir); if (commit) out[name] = commit; };
  add('loopar', root);
  let apps: fs.Dirent[] = [];
  try { apps = fs.readdirSync(path.join(root, 'apps'), { withFileTypes: true }); } catch { /* none */ }
  for (const app of apps) if (app.isDirectory() && !app.name.startsWith('.')) add(app.name, path.join(root, 'apps', app.name));
  return out;
}

let loaded: Record<string, string> | null = null;

/** Called as the core boots, before it loads the apps' code. */
export function noteLoadedCode(root = process.cwd()) { loaded = codeCommits(root); }

/** Apps whose code moved since then: the core runs the previous one until it reloads. */
export function changedSinceBoot(root = process.cwd()): string[] {
  if (!loaded) return [];
  const now = codeCommits(root);
  return Object.keys(now).filter((app) => now[app] !== loaded![app]).sort();
}
