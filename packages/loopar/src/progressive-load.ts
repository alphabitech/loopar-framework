import { createContext } from "solid-js";

/**
 * True inside a document the client loaded by navigation (not the one the
 * server rendered). There each element paints as soon as its module arrives,
 * top to bottom, instead of the page waiting for all of them (see
 * useMetaModule). Leaf module so the context keeps its identity under HMR.
 */
export const ProgressiveLoad = createContext(false);
