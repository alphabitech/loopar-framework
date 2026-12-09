import { createContext, useContext } from "react";
import { useTable } from "@@table/table-context";

/**
 * Leaf module (imports only other leaf modules) so the context keeps its identity
 * when the provider or an importer re-runs under HMR.
 */

export const ListContext = createContext<any>(null);

export function useList() {
  const list = useContext(ListContext);
  if (!list) throw new Error("useList() must be used inside the list entry.");
  const table = useTable();
  return { ...table, ...list };
}
