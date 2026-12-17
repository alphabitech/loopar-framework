import { createSignal, Show } from "solid-js";
import BaseWorkspace from "@workspace/base/base-workspace";
import { useWorkspace } from "@workspace/workspace-context";
import { Modal } from "@dialog";
import { Loader2Icon } from "@@tools/icons";
import { __ } from "@global/i18n";

/** Workspaces whose documents are full pages (forms, lists, desk pages). */
const DOCUMENT_WORKSPACES = new Set(["desk", "portal"]);

/** The views of the modal's mini-workspace, or a spinner while the first one loads. */
export function ModalViews() {
  const workspace = useWorkspace();
  return (
    <div class="space-y-4 p-2">
      <Show
        when={workspace.hasActiveView}
        fallback={
          <div class="flex items-center justify-center py-16">
            <Loader2Icon class="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        }
      >
        <workspace.ActiveView />
      </Show>
    </div>
  );
}

export function ModalWorkspace(props?) {
  const workspace = useWorkspace();
  const [open, setOpen] = createSignal(true);
  const isDocument = () => DOCUMENT_WORKSPACES.has(workspace.workspace);
  // The modal's heading says what is open (the document's entity: "Customer"), unless
  // the caller names it: the record's own name is the title of its header below.
  const title = () => props.title ?? (isDocument() && workspace.activePage ? __(workspace.activePage) : undefined);

  return (
    <BaseWorkspace menuData={props.menuData || []}>
      {/* A desk/portal document (a record's form, a page) gets nearly the
          whole screen; small flows (sign in, a confirmation) keep a dialog's size. */}
      <Modal
        open={open()}
        title={title()}
        onClose={workspace.onClose ?? (() => setOpen(false))}
        size={props.size || (isDocument() ? "xl" : "md")}
        buttons={[]}
      >
        <ModalViews />
      </Modal>
    </BaseWorkspace>
  );
}
