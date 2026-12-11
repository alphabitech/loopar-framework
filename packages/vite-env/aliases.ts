/**
 * Import aliases of the client code, shared by Vite (vite.config.ts) and
 * TypeScript (packages/loopar/bin/types/aliases.ts writes them into
 * tsconfig.aliases.json), so `@base-input` or `@loopar/form` resolve the same
 * way in the bundle and in the type check.
 */
import { readdirSync, lstatSync, realpathSync } from 'fs';
import { resolve } from 'pathe';

// Workspace packages are symlinked into node_modules. Aliases must point at
// their REAL folder: for an alias that goes through node_modules/, Vite's dev
// server treats every .js/.ts file behind it as a dependency — it appends
// `?v=<deps hash>` and serves it `immutable` for a year, so the browser keeps
// the first copy and never sees later edits (until a hard reload).
export const real = (path) => {
  try { return realpathSync(path); } catch { return path; }
};

/**
 * `@<file>` for every source file under `dir` (recursively), `@@<folder>` for
 * every folder; with `dirOnly`, folders are not walked. A file wins over a
 * same-named file deeper in the tree (components/particles.tsx over
 * components/particles/particles.tsx): folders are walked first, then the
 * folder's own files. Never left to readdir's order, which no OS guarantees.
 */
const Alias = (dir, dirOnly = false) => {
  const names = readdirSync(dir).sort();
  const isDir = (name) => lstatSync(resolve(dir, name)).isDirectory();
  return [...names.filter(isDir), ...names.filter((name) => !isDir(name))].reduce((acc, name) => {
    const fullPath = resolve(dir, name);
    const baseName = name.split(".")[0];
    const ext = name.split(".").pop()?.toLowerCase();

    if (lstatSync(fullPath).isDirectory()) {
      acc[`@@${baseName}`] = fullPath;
      !dirOnly && Object.assign(acc, Alias(fullPath));
    } else if (
      baseName.length > 0 &&
      baseName !== 'index' &&
      ['js', 'jsx', 'ts', 'tsx'].includes(ext)
    ) {
      acc[`@${baseName}`] = fullPath;
    }
    return acc;
  }, {});
};

/** The alias map (key → absolute path), in the order Vite must match them. */
export function clientAliases(framework = process.cwd()) {
  const loopar = real(resolve(framework, 'node_modules/loopar'));
  const resRoot = (...args) => resolve(framework, ...args);
  const resLoopar = (...args) => resolve(loopar, ...args);

  return {
    // Framework namespaces (the document system) FIRST: Vite matches
    // aliases in key order, and `Alias(src)` below also emits a generic
    // '@loopar' key (from src/loopar.tsx) that would swallow these.
    '@loopar/document': resLoopar('src/document'),
    '@loopar/form': resLoopar('src/document/form'),
    '@loopar/list': resLoopar('src/document/list'),
    '@loopar/page': resLoopar('src/document/page'),
    '@loopar/print': resLoopar('src/document/print'),

    ...Alias(resLoopar('src/components')),
    ...Alias(resLoopar('src'), true),
    '@cn': resolve(real(resRoot('node_modules/cn')), 'src'),
    '@app': resRoot('app/'),
    'loopar': resLoopar('src/loopar.tsx'),
    '@loopar': resLoopar('src/'),
    '@global': resLoopar('core/global'),
    '@workspace': resLoopar('src/workspace'),
    '@context': resLoopar('src/context'),
    '@services': resLoopar('services'),
    '/app': resRoot('app'),

    '@uiw': resRoot('node_modules/@uiw/'),
    'file-type': resRoot('node_modules/file-type'),
  };
}
