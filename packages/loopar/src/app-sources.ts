import apps from "virtual:loopar-apps";

/*
 * Client files of the installed apps, loaded per app (see
 * packages/vite-env/loopar-apps.ts): the entry only knows which app ships
 * each view/element file; that app's import map loads when first needed.
 */

const stem = (file: string) => file.split("/").pop().replace(/\.(jsx|tsx)$/, "");
const byStem = (glob: Record<string, any> = {}) =>
  Object.fromEntries(Object.entries(glob).map(([file, load]) => [stem(file), load]));

const appModules: Record<string, Promise<{ views: Record<string, any>; elements: Record<string, any> }>> = {};

function appModule(app: string) {
  const load = apps.load[app];
  if (!load) return Promise.resolve({ views: {}, elements: {} });
  return (appModules[app] ??= load().then((m: any) => ({ views: byStem(m.views), elements: byStem(m.elements) })));
}

/** Importer of an app's view file (`<entity>-<kind>`), or null when no app ships it. */
export function appViewImporter(name?: string) {
  const app = name ? apps.views[name] : null;
  if (!app) return null;
  return () => appModule(app).then((m) => {
    const load = m.views[name];
    return load ? load() : {};
  });
}

/** Importer of an app-provided element file (`stripe-plans`), or null. */
export function appElementImporter(name?: string) {
  const app = name ? apps.elements[name] : null;
  if (!app) return null;
  return () => appModule(app).then((m) => {
    const load = m.elements[name];
    if (!load) throw new Error(`Element "${name}" not found in app "${app}"`);
    return load();
  });
}
