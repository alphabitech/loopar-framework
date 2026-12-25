/**
 * `virtual:loopar-apps` — the client files of the installed apps, split by app.
 *
 * An `import.meta.glob` over /apps/** puts the import map of every app's views
 * and elements (paths + chunk dependencies, ~60 KB) into the entry, so every
 * page of every site downloads it. Instead:
 *
 *   import apps from "virtual:loopar-apps";
 *   apps.views["invoice-form"]   → "erp"       (file name → app: short strings)
 *   apps.elements["stripe-plans"] → "control"
 *   apps.load.erp()              → { views, elements } — that app's globs, its own chunk
 *
 * A glob needs a literal pattern, hence one generated module per app
 * (`virtual:loopar-apps/<app>`). In dev a file or app added/removed under
 * apps/ invalidates them and reloads the page.
 */
import fs from 'fs';
import path from 'path';
import { TEST_APP_PATTERN } from '../loopar/core/testing/leftovers.ts';

const ID = 'virtual:loopar-apps';
const RESOLVED = '\0' + ID;
const VIEW_RE = /\.(jsx|tsx)$/;

const isDir = (p: string) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const listDir = (p: string) => { try { return fs.readdirSync(p, { withFileTypes: true }); } catch { return []; } };

/** File stems of `dir`: files `client/<name>.jsx|tsx` at any depth. */
function clientViews(dir: string, out: string[] = [], inClient = false) {
  for (const entry of listDir(dir)) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) clientViews(full, out, entry.name === 'client');
    else if (inClient && VIEW_RE.test(entry.name)) out.push(entry.name.replace(VIEW_RE, ''));
  }
  return out;
}

function scanApps(root: string) {
  const appsDir = path.join(root, 'apps');
  const apps = listDir(appsDir)
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();
  const views: Record<string, string> = {};
  const elements: Record<string, string> = {};
  for (const app of apps) {
    for (const stem of clientViews(path.join(appsDir, app, 'modules'))) views[stem] = app;
    for (const entry of listDir(path.join(appsDir, app, 'elements'))) {
      if (entry.isFile() && VIEW_RE.test(entry.name)) elements[entry.name.replace(VIEW_RE, '')] = app;
    }
  }
  return { apps, views, elements };
}

export function looparApps() {
  let root = process.cwd();

  return {
    name: 'loopar:apps',
    configResolved(config: any) {
      root = config.root || root;
    },
    resolveId(id: string) {
      if (id === ID) return RESOLVED;
      if (id.startsWith(ID + '/')) return '\0' + id;
      return null;
    },
    load(id: string) {
      if (id === RESOLVED) {
        const { apps, views, elements } = scanApps(root);
        const load = apps
          .filter((app) => isDir(path.join(root, 'apps', app)))
          .map((app) => `  ${JSON.stringify(app)}: () => import(${JSON.stringify(`${ID}/${app}`)}),`)
          .join('\n');
        return [
          `export const views = ${JSON.stringify(views)};`,
          `export const elements = ${JSON.stringify(elements)};`,
          `export const load = {\n${load}\n};`,
          `export default { views, elements, load };`,
        ].join('\n');
      }
      if (id.startsWith(RESOLVED + '/')) {
        const app = id.slice(RESOLVED.length + 1);
        if (!/^[\w.-]+$/.test(app)) return 'export const views = {}; export const elements = {};';
        return [
          `export const views = import.meta.glob(${JSON.stringify(`/apps/${app}/modules/**/client/*.{jsx,tsx}`)});`,
          `export const elements = import.meta.glob(${JSON.stringify(`/apps/${app}/elements/*.{jsx,tsx}`)});`,
        ].join('\n');
      }
      return null;
    },
    configureServer(server: any) {
      const appsDir = path.join(root, 'apps') + path.sep;
      const affects = (file: string, isFolder: boolean) => {
        if (!file.startsWith(appsDir)) return false;
        const rel = file.slice(appsDir.length).split(path.sep);
        // A test's throwaway app (core/testing/leftovers.ts) comes and goes
        // while tests run: never a reason to reload the open pages.
        if (TEST_APP_PATTERN.test(rel[0])) return false;
        // A new/removed app folder, or a view/element file. Not the folders these
        // are in: each file says so itself, and saving a new entity makes its
        // (empty) client/ — a reload then would cut the save's own navigation.
        if (rel.length === 1) return true;
        return !isFolder && (rel.includes('client') || rel[1] === 'elements');
      };
      const refresh = (file: string, isFolder: boolean) => {
        if (!affects(file, isFolder)) return;
        for (const env of Object.values(server.environments || {}) as any[]) {
          const graph = env.moduleGraph;
          if (!graph) continue;
          for (const mod of graph.idToModuleMap?.values?.() || []) {
            if (mod.id === RESOLVED || mod.id?.startsWith(RESOLVED + '/')) graph.invalidateModule(mod);
          }
        }
        server.ws?.send?.({ type: 'full-reload' });
      };
      for (const event of ['add', 'unlink', 'addDir', 'unlinkDir']) server.watcher.on(event, (file: string) => refresh(file, event.endsWith('Dir')));
    },
  };
}
