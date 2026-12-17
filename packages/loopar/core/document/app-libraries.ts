'use strict';

/**
 * An app's own libraries (apps/<app>/package.json).
 *
 * The code of an app — and therefore its libraries — belongs to the nucleus
 * (the installation), not to a tenant: the control plane brings the code
 * (Get App, pull, version) and installs its libraries once, for every tenant.
 * Installing the app in a tenant only touches that tenant's database and
 * requires the libraries to be there already.
 *
 * Each app with dependencies is its own Bun project: its bun.lock lives in
 * the app's repo (the framework's bun.lock never changes per server, and
 * apps/ isn't part of the framework's workspaces), and its node_modules sit in
 * apps/<app>/node_modules — Bun and Vite resolve an app's imports from its
 * folder upwards, so the app sees its own libraries first and the framework's
 * after. Removing the app's folder takes its libraries with it.
 *
 * Libraries the framework already provides (solid-js, @solidjs/web, …) go in
 * the app's peerDependencies, never in dependencies: a second copy of Solid
 * breaks the page (two reactive runtimes, two hydration registries).
 */

import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { loopar } from '../loopar.ts';

/** Never installed per app: one copy for the whole page. */
const FRAMEWORK_SINGLETONS = ['solid-js', '@solidjs/web', '@solidjs/router', 'loopar'];

const readJson = (file) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
};
const mtime = (file) => {
  try { return fs.statSync(file).mtimeMs; } catch { return 0; }
};

export const appDir = (folder) => loopar.makePath(loopar.pathRoot, 'apps', folder);

/** The libraries the app declares (its package.json `dependencies`). */
export function declaredLibraries(folder) {
  const pkg = readJson(path.join(appDir(folder), 'package.json'));
  return pkg?.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {};
}

/** What the installed libraries depend on: the declared ones and the app's lockfile. */
function fingerprint(dir) {
  const pkg = readJson(path.join(dir, 'package.json')) || {};
  let lock = '';
  try { lock = fs.readFileSync(path.join(dir, 'bun.lock'), 'utf8'); } catch { /* none yet */ }
  return crypto.createHash('sha1')
    .update(JSON.stringify([pkg.dependencies || {}, pkg.peerDependencies || {}]))
    .update(lock)
    .digest('hex');
}

const MARKER = '.loopar-libraries';

/**
 * The state of the app's libraries on this server:
 *   none    — the app declares no libraries
 *   missing — declared, never installed
 *   stale   — package.json or bun.lock changed since the last install
 *   ok      — installed and current
 * Cheap (two small reads): read on every App Manager row.
 */
export function librariesState(folder) {
  const dir = appDir(folder);
  const deps = Object.keys(declaredLibraries(folder));
  if (!deps.length) return { state: 'none', libraries: [] };

  // Written after each successful install from the App Manager (markLibrariesInstalled).
  let installed = null;
  try { installed = fs.readFileSync(path.join(dir, 'node_modules', MARKER), 'utf8').trim(); } catch { /* never */ }
  const state = !installed
    ? (fs.existsSync(path.join(dir, 'node_modules')) ? 'stale' : 'missing')
    : installed === fingerprint(dir) ? 'ok' : 'stale';
  return { state, libraries: deps };
}

/** After a successful install: what was installed (the lockfile Bun just wrote included). */
export function markLibrariesInstalled(folder) {
  const dir = appDir(folder);
  fs.writeFileSync(path.join(dir, 'node_modules', MARKER), `${fingerprint(dir)}\n`);
}

/** Is the app ready to be installed / updated in a tenant, as far as libraries go? */
export const librariesReady = (folder) => ['none', 'ok'].includes(librariesState(folder).state);

/**
 * Checks the app's package.json and prepares its folder as its own Bun
 * project. Returns what the install runs with. Throws on what would break
 * the page (a framework singleton declared as a dependency).
 */
export function prepareLibrariesInstall(folder) {
  const dir = appDir(folder);
  const deps = declaredLibraries(folder);
  const names = Object.keys(deps);
  if (!names.length) {
    loopar.throw({ status: 400, title: 'Libraries', message: `"${folder}" declares no libraries (dependencies in apps/${folder}/package.json).` });
  }

  const singletons = names.filter((n) => FRAMEWORK_SINGLETONS.includes(n));
  if (singletons.length) {
    loopar.throw({
      status: 400, code: 'APP_LIBRARY_SINGLETON', title: 'Libraries',
      message: `${singletons.join(', ')} ${singletons.length > 1 ? 'are' : 'is'} provided by the framework: move ${singletons.length > 1 ? 'them' : 'it'} to peerDependencies in apps/${folder}/package.json.`,
    });
  }

  // The same package manager as the framework's (packageManager says which
  // one): an app's lockfile stays in the framework's format.
  const notes = [];
  const pkgFile = path.join(dir, 'package.json');
  const pkg = readJson(pkgFile);
  const rootManager = readJson(loopar.makePath(loopar.pathRoot, 'package.json'))?.packageManager;
  if (rootManager && pkg && pkg.packageManager !== rootManager) {
    if (pkg.packageManager) notes.push(`packageManager ${pkg.packageManager} → ${rootManager} (the framework's).`);
    pkg.packageManager = rootManager;
    fs.writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
  }

  // apps/ is not one of the framework's workspaces, so `bun install` in the
  // folder makes it its own project with its own bun.lock.
  const lockFile = path.join(dir, 'bun.lock');
  const hadLock = fs.existsSync(lockFile) && fs.statSync(lockFile).size > 0;

  // Installed files never go into the app's repo.
  const ignoreFile = path.join(dir, '.gitignore');
  const ignore = fs.existsSync(ignoreFile) ? fs.readFileSync(ignoreFile, 'utf8') : '';
  const missing = ['node_modules/'].filter((p) => !ignore.split(/\r?\n/).some((l) => l.trim() === p || l.trim() === p.slice(0, -1)));
  if (missing.length) {
    fs.writeFileSync(ignoreFile, `${ignore}${ignore && !ignore.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`);
  }

  // Libraries the framework has too: fine (the app's version wins inside the
  // app), but worth a line in the log — usually a peerDependency was meant.
  const rootModules = loopar.makePath(loopar.pathRoot, 'node_modules');
  const shadowing = names.filter((n) => fs.existsSync(path.join(rootModules, n)));

  return {
    cwd: dir,
    // Production installs exactly what the app's lockfile says; development
    // writes the lockfile, to be committed with the app.
    immutable: hadLock && process.env.NODE_ENV === 'production',
    libraries: names,
    shadowing,
    notes,
    hasClient: hasClientCode(dir),
  };
}

/** Does the app ship client code (a build is then needed for its libraries to reach the browser)? */
function hasClientCode(dir) {
  const walk = (d, depth = 0) => {
    if (depth > 6) return false;
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return false; }
    for (const e of entries) {
      if (!e.isDirectory() || e.name === 'node_modules' || e.name.startsWith('.')) continue;
      if (e.name === 'client') return true;
      if (walk(path.join(d, e.name), depth + 1)) return true;
    }
    return false;
  };
  return walk(dir);
}
