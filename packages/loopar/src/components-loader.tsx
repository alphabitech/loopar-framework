const __META_COMPONENTS__: Record<string, any> = {};
import { createMemo, useContext } from "solid-js";
import { RenderedComponents } from "./rendered-components";
import loopar from "loopar";
import {MetaComponents} from "@global/require-components";
import { registerElements } from "@global/element-definition";
import { MetaLoadError } from "./components/meta/meta-load-error";
import { appElementImporter } from "./app-sources";

// Core elements; app-provided ones (apps/<app>/elements/*.jsx|tsx) load per
// app (app-sources.ts). A core element with the same file name always wins.
const components = Object.entries(import.meta.glob(['./components/*.{jsx,tsx}']))
  .reduce<Record<string, any>>((acc, [path, module]) => {
    acc['src/' + path.split('/').pop().replace(/\.(jsx|tsx)$/, '')] = module;
    return acc;
  }, {});

// Their definitions (tiny JSON) are needed eagerly: palette, droppable rules.
Object.entries(import.meta.glob(['/apps/*/elements/elements.json'], { eager: true, import: 'default' }))
  .forEach(([path, definitions]) => registerElements(definitions, path.split('/')[2]));

function makeFailedComponent(component?, error?) {
  const Failed = () => <MetaLoadError element={component} error={error} />;
  return { default: Failed, __loadFailed: true, error };
}

function getComponent(component?) {
  if(!component) return null;
  const cParse = component.replaceAll(/_/g, "-");

  return new Promise((resolve) => {
    const cached = __META_COMPONENTS__[component];
    if (cached && !cached.__loadFailed) {
      resolve(cached);
      return;
    }

    const moduleImport = components[`src/${cParse}`] || appElementImporter(cParse) || components[`src/div`] || null;
    if(!moduleImport) {
      console.warn("Component not found: " + component);
      resolve(null);
      return;
    }

    const onFailure = (error?) => {
      console.error(`Failed to load component "${component}"`, error);
      const failed = makeFailedComponent(component, error);
      __META_COMPONENTS__[component] = failed;
      resolve(failed);
    };

    moduleImport().then((c) => {
      const promises = [];

      // An element may declare what it needs before it renders:
      // `Comp.requires = { css: [...], js: [...], modules: [...] }`.
      const requires = c?.default?.requires;
      if (requires && !Array.isArray(requires) && typeof window !== "undefined") {

        if (requires.css) {
          for (const css of requires.css) {
            promises.push(loopar.includeCSS(css));
          }
        }

        if (requires.js) {
          for (const js of requires.js) {
            promises.push(loopar.require(js));
          }
        }

        if (requires.modules) {
          promises.push(
            ComponentsLoader(requires.modules.filter((m) => m !== component))
          );
        }
      }

      Promise.all(promises).then(() => {
        if(c.default) {
          __META_COMPONENTS__[component] = c;
          resolve(c);
        }else{
          resolve(null)
        }
      }).catch(onFailure);
    }).catch(onFailure);
  });
}

async function ComponentsLoader(components?, callback?) {
  const promises = Array.from(new Set(components)).map((c) => getComponent(c));
  return Promise.all(promises).then(callback);
}

/** The element's module if it is already loaded (not a failed one). */
const loadedModule = (name?) => {
  const cached = name ? __META_COMPONENTS__[name] : null;
  return cached && !cached.__loadFailed ? cached : null;
};

/**
 * The element's module, as an accessor of a memo. Already loaded → the module
 * at once; else the memo is pending until it arrives: the <Loading> around
 * each element (MetaComponentBase) scopes the wait. On the server the render
 * waits for it; hydration adopts what the server answered (the client
 * preloads what the server rendered, __REQUIRE_COMPONENTS__, so it is there);
 * a document loaded by navigation fills in element by element.
 *
 * Only resolved modules are cached (`__META_COMPONENTS__`): a promise made
 * inside the compute is never kept, since hydration runs computes once with
 * a Promise that never settles.
 *
 * `load: false` (designer-only elements outside the designer) → null.
 */
function useMetaModule(name: () => string | null | undefined, load: () => boolean = () => true) {
  const rendered = useContext(RenderedComponents);

  const module = createMemo(() => {
    const wanted = load() && name() ? name() : null;
    if (!wanted) return null;
    rendered?.add(wanted);
    const ready = loadedModule(wanted);
    if (ready) return ready;
    return getComponent(wanted).then((value: any) => {
      if (!value?.__loadFailed || typeof window !== "undefined") return value;
      // Server: a failed import is not kept (the next render imports again, so a
      // transient failure such as a release swap doesn't stick for the life of
      // the process) and is thrown, so <Errored> leaves this element for the
      // client to render. The client keeps the error placeholder.
      delete __META_COMPONENTS__[wanted];
      throw value.error || new Error(`Failed to load component "${wanted}"`);
    });
  });

  return module;
}

/**
 * Client navigation: load the new document's elements before it is shown, so
 * the page swaps in complete instead of filling in per element. Best effort —
 * anything missed is loaded by its own <Loading>.
 */
async function DocumentComponentsLoader(__META__?) {
  try {
    await ComponentsLoader(MetaComponents(__META__, "client"));
  } catch {
    // incomplete meta (e.g. error view): the render loads what it needs
  }
}

async function MetaComponentsLoader(__META__?, environment?) {
  await ComponentsLoader(environment === "server" ? MetaComponents(__META__, environment) : __META__.__REQUIRE_COMPONENTS__);
}

export { MetaComponentsLoader, DocumentComponentsLoader, __META_COMPONENTS__, ComponentsLoader, useMetaModule };
