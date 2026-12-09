/*
 * Late binding of the document loaders for the workspace provider.
 *
 * workspace-provider needs AppSourceLoader (loader.jsx) to load the next page,
 * but loader.jsx imports the whole document tree (Entry, layouts, components),
 * and that tree imports useWorkspace from the provider. A static import from
 * the provider to loader.jsx closed one big import cycle around nearly every
 * desk module; with Vite, an HMR update inside a cycle re-runs the whole loop,
 * so editing any desk component re-created the workspace context (every
 * consumer saw an empty workspace: blank page) and the Entry cache ("rendered
 * before loadEntry"). loader.jsx registers itself here instead, and this module
 * imports nothing, so it never takes part in a cycle.
 */

let loaders = null;

/** Called by loader.jsx when it loads (entry-client / entry-server import it before rendering). */
export function provideDocumentLoaders(value?) {
  loaders = value;
}

/** `{ AppSourceLoader }` as registered by loader.jsx. */
export function documentLoaders() {
  if (!loaders) throw new Error("Document loaders are not registered: import @loopar/loader before rendering a workspace.");
  return loaders;
}
