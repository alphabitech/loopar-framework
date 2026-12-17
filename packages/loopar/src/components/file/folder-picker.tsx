import { useContext, useEffect, useState } from "react";
import loopar from "loopar";
import { Modal } from "@dialog";
import { Button } from "@cn/components/ui/button";
import { FolderIcon, FolderOpenIcon, FolderPlusIcon, HardDriveIcon, PackageIcon, CheckIcon, Loader2Icon } from "lucide-react";
import { BaseFormContext, useFormValues } from "@form-context";
import { useElementEditor } from "@context/element-editor-context";
import { useDocument } from "@loopar/document";
import { award } from "@context/permissions";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { driveLabel, request } from "./explorer-shared";

/**
 * Chooses a folder of a File Manager library (and can create one there).
 * `library`: { app } or { module } (the module's app). `onPick(path)`: '' = the root.
 */
export function FolderPickerDialog({ library, current = "", onPick, onClose }: Record<string, any>) {
  const [state, setState] = useState(null);   // { drive, tree, writable }
  const [target, setTarget] = useState(current || "");

  const load = (select?) => request("browse", {
    body: { ...library, pageSize: 1 },
    freeze: false,
    success: (r?) => {
      const e: Record<string, any> = r?.explorer || {};
      setState({ drive: e.drive || null, tree: e.tree || [], writable: e.writable !== false });
      if (select !== undefined) setTarget(select);
    },
  });

  useEffect(() => { load(); }, [library.app, library.module]); // eslint-disable-line react-hooks/exhaustive-deps

  const newFolder = () => loopar.prompt({
    title: __("New folder"),
    label: target ? __("Name (inside {0})", target) : __("Name"),
    placeholder: __("Untitled folder"),
    ok: (name?) => name && request("newFolder", {
      body: { app: state.drive, folder: target, name },
      success: () => load([target, name.trim()].filter(Boolean).join("/")),
    }),
  });

  const DriveIcon = state?.drive ? PackageIcon : HardDriveIcon;
  const canCreate = state?.writable && award("File Manager", "upload");

  return (
    <Modal open={true} size="sm" title={__("Choose a folder")} hasFooter={false} onClose={onClose}>
      {!state ? (
        <div className="flex justify-center py-10"><Loader2Icon className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          <div className="flex max-h-[50vh] flex-col gap-0.5 overflow-y-auto rounded-md border p-1" role="listbox" aria-label={__("Folders")}>
            {[{ path: "", name: driveLabel(state.drive), depth: 0, root: true }, ...state.tree.map((path) => ({
              path, name: path.slice(path.lastIndexOf("/") + 1), depth: path.split("/").length,
            }))].map((option) => {
              const active = option.path === target;
              const Icon = option.root ? DriveIcon : active ? FolderOpenIcon : FolderIcon;
              return (
                <button
                  key={option.path || "/"}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => setTarget(option.path)}
                  onDoubleClick={() => onPick(option.path)}
                  className={cn("flex items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted", active && "bg-primary/10 font-medium text-foreground")}
                  style={{ paddingLeft: `${0.5 + option.depth * 1.1}rem` }}
                >
                  <Icon className={cn("h-4 w-4 shrink-0", !option.root && "fill-amber-400/30 text-amber-500")} />
                  <span className="truncate">{option.name}</span>
                </button>
              );
            })}
          </div>
          {state.tree.length === 0 && <p className="mt-2 text-xs text-muted-foreground">{__("This library has no folders yet.")}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {canCreate && (
              <Button variant="ghost" className="gap-1.5" onClick={newFolder}><FolderPlusIcon className="h-4 w-4" />{__("New folder")}</Button>
            )}
            <div className="ml-auto flex gap-2">
              <Button variant="outline" onClick={onClose}>{__("Cancel")}</Button>
              <Button className="gap-1.5" onClick={() => onPick(target)}><CheckIcon className="h-4 w-4" />{__("Use this folder")}</Button>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}

/**
 * Element Editor helper (put it in an element's metaFields, next to its
 * folder field): shows the folder chosen in `field` and opens the picker on
 * the library `libraryField` names — "workspace", or the page's app.
 */
export function FolderPickerField({ field = "folder", libraryField = "library", when = null }: Record<string, any>) {
  const form = useContext(BaseFormContext);
  const liveValues = useFormValues();
  const editor = useElementEditor();
  const { Document }: Record<string, any> = useDocument() || {};
  const [open, setOpen] = useState(false);
  if (!form || !editor) return null;

  const values: Record<string, any> = liveValues || {};
  if (when && !when(values)) return null;

  const folder = values[field] || "";
  const library = values[libraryField] === "workspace"
    ? { app: null }
    : { module: Document?.data?.module || Document?.module || null };

  return (
    <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
      <FolderIcon className="h-4 w-4 shrink-0 fill-amber-400/30 text-amber-500" />
      <span className={cn("min-w-0 flex-1 truncate", !folder && "text-muted-foreground")}>{folder || __("Library root")}</span>
      <Button type="button" variant="outline" size="sm" className="h-7" onClick={() => setOpen(true)}>{__("Choose…")}</Button>
      {open && (
        <FolderPickerDialog
          library={library}
          current={folder}
          onClose={() => setOpen(false)}
          onPick={(path) => {
            form.setValue(editor.elementKey + field, path, { shouldDirty: true });
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
