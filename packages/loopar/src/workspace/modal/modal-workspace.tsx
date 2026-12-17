import BaseWorkspace from "@workspace/base/base-workspace";
import { useWorkspace } from "@workspace/workspace-context";
import { Modal } from "@dialog";
import { useState } from "react";
import { Loader2Icon } from "@@tools/icons";
import { __ } from "@global/i18n";

/** Workspaces whose documents are full pages (forms, lists, desk pages). */
const DOCUMENT_WORKSPACES = new Set(["desk", "portal"]);

export function ModalWorkspace(props?){
  const {openNav, ActiveView, onClose: onModalClose, workspace, activePage} = useWorkspace();
  const menuData = props.menuData || [];
  const [open, setOpen] = useState(true)
  // The modal's heading says what is open (the document's entity: "Customer"), unless
  // the caller names it: the record's own name is the title of its header below.
  const title = props.title ?? (DOCUMENT_WORKSPACES.has(workspace) && activePage ? __(activePage) : undefined);

  return (
    <BaseWorkspace menuData={menuData}>
      {/* A desk/portal document (a record's form, a page) gets nearly the
          whole screen; small flows (sign in, a confirmation) keep a dialog's size. */}
      <Modal open={open} title={title} onClose={onModalClose ?? (() => setOpen(false))} size={props.size || (DOCUMENT_WORKSPACES.has(workspace) ? "xl" : "md")} buttons={[]}>
        <div className="space-y-4 p-2">
          {ActiveView?.length ? ActiveView : (
            <div className="flex items-center justify-center py-16">
              <Loader2Icon className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      </Modal>
    </BaseWorkspace>
  )
}