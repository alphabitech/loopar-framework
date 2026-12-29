import BaseWorkspace from "@workspace/base/base-workspace";
import { useWorkspace } from "@workspace/workspace-context";
import { Modal } from "@dialog";
import { useEffect, useRef, useState } from "react";
import loopar from "loopar";
import { AppWindowIcon, ExternalLinkIcon, Loader2Icon, Maximize2Icon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { DIALOG_EXIT_MS } from "@cn/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { __ } from "@global/i18n";

/** Workspaces whose documents are full pages (forms, lists, desk pages). */
const DOCUMENT_WORKSPACES = new Set(["desk", "portal"]);

/** Leaves the modal for the document's own page: here (closing it) or in a new tab (it stays open). */
const OpenFullPage = ({ path, onClose }: Record<string, any>) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="ghost" size="icon" className="size-8" aria-label={__("Open full page")} title={__("Open full page")}>
        <Maximize2Icon className="size-4" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start">
      <DropdownMenuItem className="gap-2 [&_svg]:size-4" onSelect={() => { onClose(); loopar.navigate(path); }}>
        <AppWindowIcon />{__("Open in this tab")}
      </DropdownMenuItem>
      <DropdownMenuItem className="gap-2 [&_svg]:size-4" onSelect={() => window.open(path, "_blank", "noopener")}>
        <ExternalLinkIcon />{__("Open in a new tab")}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

export function ModalWorkspace(props?){
  const {ActiveView, onClose: onModalClose, workspace, activePage, pathname} = useWorkspace();
  const menuData = props.menuData || [];
  const [open, setOpen] = useState(true)
  // The modal's heading says what is open (the document's entity: "Customer"), unless
  // the caller names it: the record's own name is the title of its header below.
  const title = props.title ?? (DOCUMENT_WORKSPACES.has(workspace) && activePage ? __(activePage) : undefined);

  // The opener removes the modal in its onClose: told once the exit animation has played.
  const exit = useRef(null);
  useEffect(() => () => clearTimeout(exit.current), []);
  const close = () => {
    if (!open) return;
    setOpen(false);
    if (onModalClose) exit.current = setTimeout(onModalClose, DIALOG_EXIT_MS);
  };

  return (
    <BaseWorkspace menuData={menuData}>
      {/* A desk/portal document (a record's form, a page) gets nearly the
          whole screen; small flows (sign in, a confirmation) keep a dialog's size. */}
      <Modal open={open} title={title} titleActions={DOCUMENT_WORKSPACES.has(workspace) && <OpenFullPage path={pathname} onClose={close} />} onClose={close} size={props.size || (DOCUMENT_WORKSPACES.has(workspace) ? "xl" : "md")} buttons={[]}>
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