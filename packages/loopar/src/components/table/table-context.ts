import { createContext, useContext } from "solid-js";

/*
 * The list/table context object and its hook, apart from TableProvider
 * (TableContext.tsx): the provider imports the list actions menu, whose
 * dialogs read this context. This module imports nothing of the app.
 */
export const TableContext = createContext<any>(undefined);

export const useTable = () => useContext(TableContext);
