import { createContext, useContext } from "solid-js";
import { useTable } from "@@table/table-context";

/**
 * Leaf module (imports only other leaf modules) so the context keeps its identity
 * when the provider or an importer re-runs under HMR.
 */

export const ListContext = createContext<any>(null);

/** The list's API: the table's (rows, selection, search…) and the view type. Reads live (getters). */
export function useList() {
  const list = useContext(ListContext);
  if (!list) throw new Error("useList() must be used inside the list entry.");
  const table = useTable();
  return new Proxy({}, {
    get: (_, key) => (key in list ? list[key as string] : table?.[key as string]),
    has: (_, key) => key in list || (table && key in table),
  }) as any;
}
