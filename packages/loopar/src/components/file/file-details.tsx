import { useState } from "react";
import { Modal } from "@dialog";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { CopyIcon, DownloadIcon, FolderInputIcon, Trash2Icon, FolderIcon, HardDriveIcon, ExternalLinkIcon, CopyPlusIcon, RefreshCwIcon } from "@@tools/icons";
import { formatDateTime } from "@global/format";
import { FileThumb, fileSize, absoluteUrl } from "./explorer-shared";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/** Information about a file, its link, and what can be done with it. */
export function FileDetails({ file, library, onClose, onCopyUrl, onDownload, onMove, onDelete }: Record<string, any>) {
  const rows = [
    [__("Library"), library],
    [__("Folder"), file.folder || "/"],
    [__("Type"), [file.type, file.extention && `.${file.extention}`].filter(Boolean).join(" · ")],
    [__("Size"), fileSize(file.size)],
    [__("Modified"), file.created_at ? formatDateTime(file.created_at, "short") : "—"],
    [__("Uploaded by"), file.uploaded_by || "—"],
    [__("Storage"), file.storage_driver || "local"],
  ];

  return (
    <Modal open={true} size="md" title={file.name} hasFooter={false} onClose={onClose}>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex aspect-square w-full shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/40 p-2 sm:w-48">
          <FileThumb file={file} full />
        </div>
        <dl className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] content-start gap-x-4 gap-y-1.5 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="truncate" title={String(value)}>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-4 flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">{__("Link")}</span>
        <div className="flex gap-2">
          <Input readOnly value={absoluteUrl(file.src)} onFocus={(e) => e.target.select()} className="h-9 font-mono text-xs" />
          <Button variant="outline" size="sm" className="gap-1.5 h-9" onClick={() => onCopyUrl(file)}><CopyIcon className="h-4 w-4" />{__("Copy")}</Button>
        </div>
        <span className="text-xs text-muted-foreground">{__("Moving the file to another folder keeps this link.")}</span>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {onDelete && <Button variant="ghost" className="gap-1.5 text-destructive hover:text-destructive" onClick={onDelete}><Trash2Icon className="h-4 w-4" />{__("Delete")}</Button>}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button className="gap-1.5" variant="outline" onClick={() => window.open(file.src, "_blank", "noopener")}><ExternalLinkIcon className="h-4 w-4" />{__("Open")}</Button>
          <Button className="gap-1.5" variant="outline" onClick={() => onDownload(file)}><DownloadIcon className="h-4 w-4" />{__("Download")}</Button>
          {onMove && <Button className="gap-1.5" onClick={onMove}><FolderInputIcon className="h-4 w-4" />{__("Move to…")}</Button>}
        </div>
      </div>
    </Modal>
  );
}

/** Chooses the folder (of the same library) to move files into. */
export function MoveDialog({ names, tree, current, library, onClose, onMove }: Record<string, any>) {
  const [target, setTarget] = useState(current ?? "");
  const options = [{ path: "", name: library, depth: 0, root: true }, ...tree.map((path) => ({
    path,
    name: path.slice(path.lastIndexOf("/") + 1),
    depth: path.split("/").length,
  }))];

  return (
    <Modal
      open={true}
      size="sm"
      title={names.length === 1 ? __("Move {0}", names[0]) : __("Move {0} files", names.length)}
      hasFooter={false}
      onClose={onClose}
    >
      <div className="flex max-h-[50vh] flex-col gap-0.5 overflow-y-auto rounded-md border p-1" role="listbox" aria-label={__("Folders")}>
        {options.map((option) => {
          const Icon = option.root ? HardDriveIcon : FolderIcon;
          const active = option.path === target;
          return (
            <button
              key={option.path || "/"}
              type="button"
              role="option"
              aria-selected={active}
              onClick={() => setTarget(option.path)}
              onDoubleClick={() => onMove(option.path)}
              className={cn("flex items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted", active && "bg-primary/10 font-medium text-foreground")}
              style={{ paddingLeft: `${0.5 + option.depth * 1.1}rem` }}
            >
              <Icon className={cn("h-4 w-4 shrink-0", !option.root && "fill-amber-400/30 text-amber-500")} />
              <span className="truncate">{option.name}</span>
              {option.path === current && <span className="ml-auto text-xs text-muted-foreground">{__("Current")}</span>}
            </button>
          );
        })}
      </div>
      {tree.length === 0 && <p className="mt-2 text-xs text-muted-foreground">{__("This library has no folders yet: create one with New folder.")}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button className="gap-1.5" variant="outline" onClick={onClose}>{__("Cancel")}</Button>
        <Button className="gap-1.5" disabled={current !== null && target === current} onClick={() => onMove(target)}><FolderInputIcon className="h-4 w-4" />{__("Move here")}</Button>
      </div>
    </Modal>
  );
}


/**
 * Files about to be uploaded whose names the library already has. "Replace"
 * keeps the name (and the link: every record and page that uses the file
 * shows the new one); "Keep both" stores the new file under another name.
 */
export function ConflictDialog({ names, total, onChoose, onClose }: Record<string, any>) {
  const shown = names.slice(0, 5);
  return (
    <Modal
      open={true}
      size="sm"
      title={names.length === 1 ? __("{0} already exists", names[0]) : __("{0} files already exist", names.length)}
      hasFooter={false}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">
        {names.length === 1
          ? __("This library already has a file with this name. Replacing it keeps its link, so records and pages that use it will show the new file.")
          : __("This library already has files with these names. Replacing them keeps their links, so records and pages that use them will show the new files.")}
      </p>
      {names.length > 1 && (
        <ul className="mt-3 space-y-1 text-sm">
          {shown.map((name) => <li key={name} className="truncate font-mono text-xs">{name}</li>)}
          {names.length > shown.length && <li className="text-xs text-muted-foreground">{__("and {0} more", names.length - shown.length)}</li>}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" className="gap-1.5" onClick={() => onChoose("skip")}>
          {total > names.length ? __("Skip these") : __("Cancel")}
        </Button>
        <Button variant="outline" className="gap-1.5" onClick={() => onChoose("keep")}><CopyPlusIcon className="h-4 w-4" />{__("Keep both")}</Button>
        <Button className="gap-1.5" onClick={() => onChoose("replace")}><RefreshCwIcon className="h-4 w-4" />{__("Replace")}</Button>
      </div>
    </Modal>
  );
}
