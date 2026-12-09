import { createContext, useContext } from "react";

/**
 * Leaf module (imports nothing from the app) so the context keeps its identity
 * when the provider or an importer re-runs under HMR.
 */

export const ViewOptionsContext = createContext<any>({ options: {}, patch: () => {} });

export const useViewOptions = () => useContext(ViewOptionsContext).options;
export const useViewOptionsPatch = () => useContext(ViewOptionsContext).patch;
