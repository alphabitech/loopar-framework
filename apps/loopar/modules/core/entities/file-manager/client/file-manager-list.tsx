'use strict';

import { useCallback, useRef, useState } from 'react';
import { useDocument, useActions } from '@loopar/document';
import { UploadIcon, FolderPlusIcon } from 'lucide-react';
import { __ } from 'loopar';
import DeskUI from "@loopar/document/chrome/desk-ui";
import { useWorkspace } from "@workspace/workspace-context";
import { urlWith } from "@@table/list-url";
import { useTable } from "@@table/table-context";
import { FileExplorer } from "@@file/file-explorer";

/** Files aren't created from a form: the explorer is the only view (no view switch, no New). */
export const config = { onlyGrid: true, hasListSettings: false, hasSelectAll: false };

const DEFAULTS = { app: "", folder: "", search: "", sort: "name", order: "asc", page: 1 };

/**
 * File Manager: a file explorer (libraries, virtual folders, grid/list).
 * On its desk page the location lives in the URL. Opened as a picker by a
 * file input (`onSelect`, `multiple`, `accept` from the opener) it moves on
 * its own and hands the chosen files to `onSelect`, starting at the opener's
 * `library` ({ app } or { module }) when it names one.
 */
export default function FileManagerList() {
  const { ctrl } = useDocument();
  // The list layer's Document follows each navigation (the view's own context may not re-render).
  const { Document } = useTable();
  const { onSelect, multiple, accept, library } = ctrl.props;
  const { pathname, navigate } = useWorkspace();
  const picker = typeof onSelect === "function";
  const explorer = useRef(null);
  const [canUpload, setCanUpload] = useState(false);

  useActions({
    newFolder: { label: __("New folder"), icon: FolderPlusIcon, disabled: !canUpload, onClick: () => explorer.current?.newFolder() },
    upload: { label: __("Upload"), icon: UploadIcon, primary: true, disabled: !canUpload, onClick: () => explorer.current?.upload() },
  });

  const onNavigate = useCallback((location?) => {
    navigate(urlWith(pathname, (params) => {
      for (const [key, fallback] of Object.entries(DEFAULTS)) {
        const value = location[key] ?? "";
        if (value === "" || value === null || String(value) === String(fallback)) params.delete(key);
        else params.set(key, value);
      }
    }));
  }, [pathname, navigate]);

  return (
    <DeskUI docRef={ctrl}>
      <FileExplorer
        ref={explorer}
        onChange={({ canUpload }: Record<string, any>) => setCanUpload(canUpload)}
        data={Document.explorer}
        onNavigate={picker ? null : onNavigate}
        inlineActions={picker}
        picker={picker ? { multiple: !!multiple, accept, onPick: onSelect, library } : null}
      />
    </DeskUI>
  );
}
