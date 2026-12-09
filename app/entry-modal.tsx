import { useMemo } from "react";
import App from "./App.tsx";
import { ModalWorkspace } from "@workspace/modal/modal-workspace";
import { PanelWorkspace } from "@workspace/modal/panel-workspace";
import { getWorkspaceName } from "@global/router-utils";
import { provideEntryModal, provideEntryPanel } from "@loopar/entry-modal-host";

/**
 * A modal renders a mini-workspace. It CANNOT nest a second <Router> (react
 * router forbids it), so it navigates via local in-memory state instead: the
 * secondary WorkspaceProvider drives its own `pathname` and its links are
 * intercepted by context (see Link). `primary={false}` keeps it from touching
 * the singleton / socket / session. The workspace is derived from the initial
 * path so hosted docs route as their real workspace (e.g. `auth`), not "modal".
 */
export function EntryModal(props?){
  return <Entry {...props} Workspace={ModalWorkspace} />;
}

/** The same mini-workspace in place, without a dialog (a side panel). */
export function EntryPanel(props?){
  return <Entry {...props} Workspace={PanelWorkspace} />;
}

function Entry({ __META__, View, initialPath, onClose, onSaved, Workspace }: Record<string, any>){
  const path = initialPath || (typeof window !== "undefined" ? window.location.pathname : "/");
  const workspace = getWorkspaceName(path);

  // Stable while its inputs are: a parent that re-renders often (a call's room)
  // must not boot the mini-workspace again on every render.
  const meta = useMemo(() => ({
    ...(__META__ || {}),
    name: workspace,
    components: {Workspace, View},
    environment: "client",
    services: {}
  }), [__META__, workspace, Workspace, View]);

  return (
    <App
      __META__={meta}
      permissions={__META__?.permissions}
      pathname={path}
      primary={false}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

// Components reach it through @loopar/entry-modal-host (see there why).
provideEntryModal(EntryModal);
provideEntryPanel(EntryPanel);
