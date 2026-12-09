import { createContext, useContext } from "react";

/**
 * Leaf module (imports nothing from the app) so the context keeps its identity
 * when the provider or an importer re-runs under HMR.
 */

export const DialogContext = createContext<any>(undefined);

export const useDialogContext = () => useContext(DialogContext) || { inDialog: false };
