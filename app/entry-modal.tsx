import { createMemo } from "solid-js";
import App from "./App.tsx";
import { ModalWorkspace } from "@workspace/modal/modal-workspace";
import { PanelWorkspace } from "@workspace/modal/panel-workspace";
import { getWorkspaceName } from "@global/router-utils";
import { provideEntryModal, provideEntryPanel } from "@loopar/entry-modal-host";

/**
 * A modal renders a mini-workspace that navigates via local in-memory state:
 * the secondary WorkspaceProvider drives its own `pathname` and its links are
 * intercepted by context (see Link). `primary={false}` keeps it from touching
 * the singleton / socket / session. The workspace is derived from the initial
 * path so hosted docs route as their real workspace (e.g. `auth`), not "modal".
 */
export function EntryModal(props?) {
  return <Entry {...props} Workspace={ModalWorkspace} />;
}

/** The same mini-workspace in place, without a dialog (a side panel). */
export function EntryPanel(props?) {
  return <Entry {...props} Workspace={PanelWorkspace} />;
}

function Entry(props: Record<string, any>) {
  const path = () => props.initialPath || (typeof window !== "undefined" ? window.location.pathname : "/");

  const meta = createMemo(() => ({
    ...(props.__META__ || {}),
    name: getWorkspaceName(path()),
    components: { Workspace: props.Workspace, View: props.View },
    environment: "client",
    services: {},
  }));

  return (
    <App
      __META__={meta() as any}
      permissions={props.__META__?.permissions}
      pathname={path()}
      primary={false}
      onClose={props.onClose}
      onSaved={props.onSaved}
    />
  );
}

// Components reach it through @loopar/entry-modal-host (see there why).
provideEntryModal(EntryModal);
provideEntryPanel(EntryPanel);
