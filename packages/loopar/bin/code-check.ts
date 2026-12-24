/**
 * Do the apps on this server work with the framework that is on disk?
 *
 * Every app shares the framework, and each has its own repository: bringing
 * a new framework without the apps' matching changes leaves them importing
 * something that is no longer there. The core still starts (a broken module
 * is skipped, warm-boot.ts) and the error shows up later, to whoever opens
 * that page. This looks before the new code goes live: it loads every
 * server module the core would load, and checks that each document's kind
 * (Entity, Page Builder…) still exists.
 *
 * It reads code only: no database, no tenant. What a tenant's data still has to
 * catch up with is its apps' Update.
 *
 * It imports the modules, so it runs in its own process
 * (bin/build/check-code.ts); `checkCode` is how the rest asks for it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export interface CodeProblem {
  app: string;
  /** Relative to the project. */
  file: string;
  message: string;
}

export interface CodeCheck {
  /** In apps some site has installed: the new code must not go live. */
  problems: CodeProblem[];
  /** In apps nobody has installed. */
  unused: CodeProblem[];
}

const DEFINITION = '.def.ts';
const SKIP_DIRS = new Set(['node_modules', 'client', 'elements', 'test', 'uploads', 'public', 'migrations']);

const listDir = (dir: string) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
const readJson = (file: string) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

const appFolders = (root: string) =>
  listDir(path.join(root, 'apps')).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort();

/** Apps installed in some site (sites/<tenant>/config/installed-apps.json). The framework's own always counts. */
export function appsInUse(root: string): Set<string> {
  const used = new Set(['loopar']);
  for (const site of listDir(path.join(root, 'sites'))) {
    for (const app of Object.keys(readJson(path.join(root, 'sites', site.name, 'config', 'installed-apps.json')) || {})) used.add(app);
  }
  return used;
}

function walk(dir: string, visit: (file: string) => void) {
  for (const entry of listDir(dir)) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name)) walk(full, visit); }
    else visit(full);
  }
}

/** The modules the core loads from an app: its hooks (installer, jobs, boot…) and everything server-side of its modules. */
function serverModules(appDir: string) {
  const definitions: string[] = [];
  const modules: string[] = [];
  const source = (file: string) => /\.(ts|js)$/.test(file) && !/\.(d|test)\.ts$/.test(file);
  for (const entry of listDir(appDir)) {
    // A file at the root that exports nothing is a script of the app's own, not a hook.
    if (entry.isFile() && source(entry.name) && /^export\s/m.test(fs.readFileSync(path.join(appDir, entry.name), 'utf8'))) modules.push(path.join(appDir, entry.name));
  }
  walk(path.join(appDir, 'modules'), (file) => {
    if (file.endsWith(DEFINITION)) definitions.push(file);
    else if (source(file)) modules.push(file);
  });
  return { definitions, modules };
}

/** One line, without this machine's paths. */
const reason = (error: unknown, root: string) =>
  String((error as Error)?.message || error).replaceAll(`${root}${path.sep}`, '').split('\n').map((l) => l.trim()).filter(Boolean)[0] || 'unknown error';

/** Runs in its own process: whatever the modules do as they load stays there. */
export async function checkAppsCode(root: string): Promise<CodeCheck> {
  const { readDefinition } = await import('../core/global/definition-file.ts');
  await import('../core/loopar.ts'); // the globals and the `loopar` the modules expect

  const roots = [
    { app: 'loopar', dir: path.join(root, 'packages/loopar/apps/core') },
    ...appFolders(root).map((app) => ({ app, dir: path.join(root, 'apps', app) })),
  ];
  const found: CodeProblem[] = [];
  const add = (app: string, file: string, error: unknown) =>
    found.push({ app, file: path.relative(root, file).split(path.sep).join('/'), message: reason(error, root) });

  const documents: { app: string; file: string; name: string; kind: string }[] = [];
  for (const { app, dir } of roots) {
    const { definitions, modules } = serverModules(dir);
    for (const file of definitions) {
      try {
        const definition = readDefinition(file.slice(0, -DEFINITION.length));
        if (definition) documents.push({ app, file, name: definition.name, kind: definition.__ENTITY__ || 'Entity' });
      } catch (e) { add(app, file, e); }
    }
    for (const file of modules) {
      try { await import(pathToFileURL(file).href); } catch (e) { add(app, file, e); }
    }
  }

  const names = new Set(documents.map((d) => d.name));
  for (const d of documents) {
    if (!names.has(d.kind)) add(d.app, d.file, `"${d.name}" is a ${d.kind}, which no longer exists`);
  }

  const used = appsInUse(root);
  return { problems: found.filter((p) => used.has(p.app)), unused: found.filter((p) => !used.has(p.app)) };
}

let checking: Promise<CodeCheck> | null = null;

/** checkAppsCode in its own process; callers at the same time share one. Throws when the check itself can't run. */
export function checkCode(root: string): Promise<CodeCheck> {
  checking ??= (async () => {
    try {
      const child = Bun.spawn([process.execPath, 'bin/build/check-code.ts', '--json'], { cwd: root, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
      const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
      await child.exited;
      // The modules may print as they load: the answer is the last line.
      try { return JSON.parse(out.trim().split('\n').pop() || '') as CodeCheck; }
      catch { throw new Error(`The apps' code could not be checked: ${err.trim().split('\n').pop() || `exit ${child.exitCode}`}`); }
    } finally {
      checking = null;
    }
  })();
  return checking;
}

/** "shop: …/home-controller.ts — Export named 'X' not found" lines, for people. */
export function describeProblems(problems: CodeProblem[], max = 8): string[] {
  const lines = problems.slice(0, max).map((p) => `${p.app}: ${p.file} — ${p.message}`);
  if (problems.length > max) lines.push(`… ${problems.length - max} more`);
  return lines;
}

/** Throws, naming them, when installed apps don't work with the code on disk. */
export async function assertAppsLoad(root: string) {
  const { problems } = await checkCode(root);
  if (!problems.length) return;
  throw Object.assign(
    new Error(`The new code doesn't work with every installed app, so it was not put live:\n${describeProblems(problems).join('\n')}\nBring the matching version of ${[...new Set(problems.map((p) => p.app))].join(', ')} and try again.`),
    { status: 409, code: 'APPS_DONT_LOAD', problems },
  );
}
