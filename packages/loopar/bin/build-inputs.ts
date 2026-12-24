/**
 * What a build was made of, and whether the code on disk still matches it.
 *
 * Each build writes what it used next to its bundles
 * (build/releases/<tag>/inputs.<client|server>.json, by the Vite plugin in
 * packages/vite-env/build-inputs.ts): every source file, the views and elements it
 * found, the libraries and the stylesheet Tailwind compiled. `buildStatus`
 * compares that with the disk. It looks at contents, not at how they got
 * there: a pull (from the App Manager or the console), a version switch, an
 * edit or a rollback to an older release all read the same way, and a change
 * the build doesn't use (a server model, a field's label) asks for nothing.
 *
 * Tailwind reads classes from any file (an entity's definition too), so its part is
 * compared by result: the same stylesheet, compiled again.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export type BuildTarget = 'client' | 'server';

export interface BuildInputs {
  /** Source file (relative to the project) → hash of its content. */
  files: Record<string, string>;
  /** Files found by pattern, that nothing has to import: a new one is a change. */
  found: string[];
  /** Owner (app, or "loopar") → hash of its libraries. */
  libraries: Record<string, string>;
  /** Hash of the compiled stylesheet (client only). */
  styles?: string;
}

export interface BuildChange {
  app: string;
  reason: 'code' | 'removed' | 'libraries' | 'styles';
  /** The files behind it (none for libraries and styles). */
  files: string[];
}

export interface BuildStatus {
  /** `unknown`: no release, or one built before builds recorded this. */
  state: 'current' | 'outdated' | 'unknown';
  changes: BuildChange[];
}

const TARGETS: BuildTarget[] = ['client', 'server'];
const STYLESHEET = 'app/src/styles/main.css';
/** Shape the build without being part of it. */
const CONFIG_FILES = ['main.html', 'vite.config.ts', 'packages/vite-env/vite.config.ts', 'packages/vite-env/aliases.ts', 'packages/vite-env/loopar-apps.ts'];

const digest = (content: string | Buffer) => createHash('sha1').update(content).digest('hex');
const hashFile = (file: string) => { try { return digest(fs.readFileSync(file)); } catch { return null; } };
const readText = (file: string) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const readJson = (file: string) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const listDir = (dir: string) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };

export const inputsFile = (releaseDir: string, target: BuildTarget) => path.join(releaseDir, `inputs.${target}.json`);

const appFolders = (root: string) =>
  listDir(path.join(root, 'apps')).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort();

/** The app a file belongs to; the framework is "loopar", like its own app. */
const ownerOf = (file: string) => /^apps\/([^/]+)\//.exec(file)?.[1] ?? 'loopar';

function walk(dir: string, visit: (file: string) => void) {
  for (const entry of listDir(dir)) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, visit);
    else visit(full);
  }
}

/** What the client's globs match (import.meta.glob, virtual:loopar-apps) and the public files Vite copies. */
function findByPattern(root: string): string[] {
  const out: string[] = [];
  const collect = (dir: string, wanted: (rel: string) => boolean) => walk(path.join(root, dir), (full) => {
    const rel = path.relative(root, full).split(path.sep).join('/');
    if (wanted(rel)) out.push(rel);
  });
  const view = (rel: string) => /\/client\/[^/]+\.(jsx|tsx)$/.test(rel);
  collect('packages/loopar/src', (rel) => /\.(jsx|tsx)$/.test(rel));
  collect('packages/loopar/apps/core/modules', view);
  collect('public', () => true);
  for (const app of appFolders(root)) {
    collect(`apps/${app}/modules`, view);
    collect(`apps/${app}/elements`, (rel) => /^apps\/[^/]+\/elements\/([^/]+\.(jsx|tsx)|elements\.json)$/.test(rel));
  }
  return out.sort();
}

/** Of the framework and of the apps with client code: an app's server uses its libraries without a build. */
function librariesOf(root: string, found: string[]): Record<string, string> {
  const out: Record<string, string> = { loopar: digest(readText(path.join(root, 'bun.lock'))) };
  for (const app of new Set(found.filter((f) => f.startsWith('apps/')).map(ownerOf))) {
    const dir = path.join(root, 'apps', app);
    const deps = readJson(path.join(dir, 'package.json'))?.dependencies;
    if (!deps || !Object.keys(deps).length) continue;
    // The marker (core/document/app-libraries.ts) changes when they are installed, not only declared.
    out[app] = digest(JSON.stringify(deps) + readText(path.join(dir, 'bun.lock')) + readText(path.join(dir, 'node_modules', '.loopar-libraries')));
  }
  return out;
}

/** Compile the stylesheet as the build does (same compiler, same sources) and hash it. */
async function stylesOf(root: string): Promise<string> {
  // The compiler and scanner of the plugin the build uses: they come with it.
  const from = path.dirname(Bun.resolveSync('@tailwindcss/vite', fs.realpathSync(path.join(root, 'packages/vite-env'))));
  const load = (name: string) => import(Bun.resolveSync(name, from));
  const [{ compile }, { Scanner }] = [await load('@tailwindcss/node'), await load('@tailwindcss/oxide')];
  const file = path.join(root, STYLESHEET);
  const compiler = await compile(fs.readFileSync(file, 'utf8'), { base: path.dirname(file), onDependency() {} });
  const sources = [
    ...(compiler.root === 'none' ? [] : [compiler.root ? { ...compiler.root, negated: false } : { base: root, pattern: '**/*', negated: false }]),
    ...compiler.sources,
  ];
  return digest(compiler.build(new Scanner({ sources }).scan().sort()));
}

/** What a build that used `modules` (absolute paths) was made of. */
export async function collectInputs(root: string, target: BuildTarget, modules: Iterable<string>): Promise<BuildInputs> {
  const found = findByPattern(root);
  const files: Record<string, string> = {};
  const add = (rel: string) => { const hash = hashFile(path.join(root, rel)); if (hash) files[rel] = hash; };
  for (const id of modules) {
    const file = id.split('?')[0];
    if (!path.isAbsolute(file)) continue;
    const rel = path.relative(root, file).split(path.sep).join('/');
    if (!rel.startsWith('../') && !rel.includes('node_modules/') && !rel.startsWith('app/auto/')) add(rel);
  }
  for (const rel of [...found, ...CONFIG_FILES]) add(rel);
  return {
    files, found, libraries: librariesOf(root, found),
    ...(target === 'client' && { styles: await stylesOf(root) }),
  };
}

export function writeInputs(releaseDir: string, target: BuildTarget, inputs: BuildInputs) {
  fs.mkdirSync(releaseDir, { recursive: true });
  fs.writeFileSync(inputsFile(releaseDir, target), JSON.stringify(inputs));
}

/**
 * Does the live release (`dist`) match the code on disk? Compiles the
 * stylesheet, so it runs in its own process (`bun loopar build status`), not
 * in the core.
 */
export async function buildStatus(root: string, releaseDir = path.join(root, 'dist')): Promise<BuildStatus> {
  const built = TARGETS.map((target) => readJson(inputsFile(releaseDir, target)) as BuildInputs | null);
  if (built.some((b) => !b?.files)) return { state: 'unknown', changes: [] };

  const changes = new Map<string, BuildChange>();
  const note = (app: string, reason: BuildChange['reason'], file?: string) => {
    const key = `${app}:${reason}`;
    if (!changes.has(key)) changes.set(key, { app, reason, files: [] });
    if (file) changes.get(key)!.files.push(file);
  };

  const apps = new Set(appFolders(root));
  const files: Record<string, string> = Object.assign({}, ...built.map((b) => b!.files));
  for (const [file, hash] of Object.entries(files)) {
    if (hashFile(path.join(root, file)) === hash) continue;
    const app = ownerOf(file);
    if (file.startsWith('apps/') && !apps.has(app)) note(app, 'removed');
    else note(app, 'code', file);
  }
  const known = new Set(built.flatMap((b) => b!.found));
  const found = findByPattern(root);
  for (const file of found) if (!known.has(file)) note(ownerOf(file), 'code', file);

  const libraries = librariesOf(root, found);
  for (const [app, hash] of Object.entries(libraries)) if (built[0]!.libraries[app] !== hash) note(app, 'libraries');

  // The slow part, and any other change already asks for a build.
  if (!changes.size && await stylesOf(root) !== built[0]!.styles) note('loopar', 'styles');

  return { state: changes.size ? 'outdated' : 'current', changes: [...changes.values()] };
}

let checking: Promise<BuildStatus> | null = null;

/** buildStatus in its own process (bin/build/status.ts); callers at the same time share one. */
export function checkBuild(root: string): Promise<BuildStatus> {
  checking ??= (async () => {
    try {
      const child = Bun.spawn([process.execPath, 'bin/build/status.ts', '--json'], { cwd: root, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
      const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
      if (await child.exited !== 0) throw new Error(err.trim() || `exit ${child.exitCode}`);
      return JSON.parse(out) as BuildStatus;
    } catch (e) {
      console.warn(`[build] status check failed: ${(e as Error).message}`);
      return { state: 'unknown' as const, changes: [] };
    } finally {
      checking = null;
    }
  })();
  return checking;
}
