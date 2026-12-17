import { createContext } from "solid-js";

/**
 * Leaf module (imports nothing from the app) so the context keeps its identity
 * when the provider or an importer re-runs under HMR.
 */

/**
 * Request-scoped Set of the elements a server render used (entry-server provides
 * it). Sent to the client as `__REQUIRE_COMPONENTS__` so hydration starts with
 * them already loaded. Only an optimisation: a missing one just suspends.
 */
export const RenderedComponents = createContext<Set<string> | null>(null);

