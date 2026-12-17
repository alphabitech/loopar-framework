import { createSignal, untrack } from "solid-js";
import { useDocument, useActions } from '@loopar/document';
import { UploadIcon, FolderPlusIcon } from '@@tools/icons';
import { __ } from 'loopar';
import DeskUI from "@loopar/document/chrome/desk-ui";
import { useWorkspace } from "@workspace/workspace-context";
import { urlWith } from "@@table/list-url";
import { useTable } from "@@table/table-context";
import { FileExplorer, type ExplorerApi } from "@@file/file-explorer";

/** Files aren't created from a form: the explorer is the only view (no view switch, no New). */
export const config = { onlyGrid: true, hasListSettings: false, hasSelectAll: false };

const DEFAULTS = { app: "", folder: "", search: "", sort: "name", order: "asc", page: 1 };

/**
 * File Manager: a file explorer (libraries, virtual folders, grid/list).
 * On its desk page the location lives in the URL. Opened as a picker by a
 * file input (`onSelect`, `multiple`, `accept` from the opener) it moves on
 * its own and hands the chosen files to `onSelect`.
 */
export default function FileManagerList() {
  const document = useDocument();
  // The list layer's Document follows each navigation (the view's own context may not re-render).
  const table = useTable();
  const ctrl = document.ctrl;
  // How it was opened (desk page or picker) is fixed for the mount.
  const { onSelect, multiple, accept } = untrack(() => {
    const opened = ctrl.props;
    return { onSelect: opened.onSelect, multiple: opened.multiple, accept: opened.accept };
  });
  const workspace = useWorkspace();
  const picker = typeof onSelect === "function";
  let explorer: ExplorerApi | null = null;
  const [canUpload, setCanUpload] = createSignal(false, { ownedWrite: true });

  useActions({
    newFolder: () => ({ label: __("New folder"), icon: FolderPlusIcon, disabled: !canUpload(), onClick: () => explorer?.newFolder() }),
    upload: () => ({ label: __("Upload"), icon: UploadIcon, primary: true, disabled: !canUpload(), onClick: () => explorer?.upload() }),
  });

  const onNavigate = (location: Record<string, any>) => {
    workspace.navigate(urlWith(workspace.pathname, (params) => {
      for (const [key, fallback] of Object.entries(DEFAULTS)) {
        const value = location[key] ?? "";
        if (value === "" || value === null || String(value) === String(fallback)) params.delete(key);
        else params.set(key, value);
      }
    }));
  };

  return (
    <DeskUI docRef={ctrl}>
      <FileExplorer
        api={(api) => { explorer = api; }}
        onChange={(state) => setCanUpload(state.canUpload)}
        data={table.Document.explorer}
        onNavigate={picker ? null : onNavigate}
        inlineActions={picker}
        picker={picker ? { multiple: !!multiple, accept, onPick: onSelect } : null}
      />
    </DeskUI>
  );
}
