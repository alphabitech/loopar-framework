import { createContext, useContext } from "react";

/*
 * The workspace context object and useWorkspace, apart from WorkspaceProvider
 * (workspace-provider.jsx). That module is not a Fast Refresh boundary and
 * sits under many imports (components-loader globs every component), so an
 * HMR update of almost any component used to re-run it: a NEW context object,
 * which every re-run consumer then read without a provider above it — an
 * empty workspace (blank page, no user) until a reload. This module imports
 * nothing of the app, so no update re-runs it and the context keeps its
 * identity.
 */

/** Value seen without a provider (should not happen inside a workspace). */
const initialState = {
  theme: "system",
  setTheme: () => null,
  openNav: null,
  setOpenNav: () => null,
  ActiveView: null,
  setDocuments: () => null,
  activePage: "",
  setActivePage: () => null,
  activeModule: "",
  setActiveModule: () => null,
  pathname: "",
  award: () => null
}

export const WorkspaceProviderContext = createContext<any>(initialState);

export const useWorkspace = () => {
  const context = useContext(WorkspaceProviderContext)

  if (context === undefined)
    throw new Error("useWorkspace must be used within a WorkspaceProvider")

  return context
}
