import { createContext, useContext } from "react";

/*
 * The list/table context object and its hook, apart from TableProvider
 * (TableContext.jsx). The provider imports the list actions menu, whose
 * dialogs read this context: with context and provider in one module that
 * was an import cycle, and an HMR update inside a cycle re-runs it — a new
 * context object that the mounted provider no longer feeds. This module
 * imports nothing of the app, so it is never re-run by such an update.
 */
export const TableContext = createContext<any>(undefined);

export const useTable = () => useContext(TableContext);
