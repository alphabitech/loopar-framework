import { createContext, useContext } from "solid-js";

/**
 * Leaf module (imports nothing from the app) so the context keeps its identity
 * when the provider or an importer re-runs under HMR.
 */

/**
 * Base layer of every entry: publishes the controller, the Document and the
 * entry's layout. `useDocument()` → { ctrl, Document, inModal, onClose, onSaved, ... }.
 */
export const DocumentContext = createContext<any>({});

export const useDocument = () => useContext(DocumentContext);
