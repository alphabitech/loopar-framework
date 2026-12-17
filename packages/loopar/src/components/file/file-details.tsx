import { createSignal, For, Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { Modal } from "@dialog";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { CopyIcon, DownloadIcon, FolderInputIcon, Trash2Icon, FolderIcon, HardDriveIcon, ExternalLinkIcon, CopyPlusIcon, RefreshCwIcon } from "@@tools/icons";
import { formatDateTime } from "@global/format";
import { FileThumb, fileSize, absoluteUrl } from "./explorer-shared";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/** Information about a file, its link, and what can be done with it. */
export function FileDetails(props: { file: any; library: string; onClose: () => void; onCopyUrl: (file: any) => void; onDownload: (file: any) => void; onMove?: () => void; onDelete?: () => void }) {
  const file = () => props.file;
  const rows = () => [
    [__("Library"), props.library],
    [__("Folder"), file().folder || "/"],
    [__("Type"), [file().type, file().extention && `.${file().extention}`].filter(Boolean).join(" · ")],
    [__("Size"), fileSize(file().size)],
    [__("Modified"), file().created_at ? formatDateTime(file().created_at, "short") : "—"],
    [__("Uploaded by"), file().uploaded_by || "—"],
    [__("Storage"), file().storage_driver || "local"],
  ];

  return (
    <Modal open={true} size="md" title={file().name} hasFooter={false} onClose={props.onClose}>
      <div class="flex flex-col gap-4 sm:flex-row">
        <div class="flex aspect-square w-full shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/40 p-2 sm:w-48">
          <FileThumb file={file()} full />
        </div>
        <dl class="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] content-start gap-x-4 gap-y-1.5 text-sm">
          <For each={rows()}>{([label, value]) => (
            <div class="contents">
              <dt class="text-muted-foreground">{label}</dt>
              <dd class="truncate" title={String(value)}>{value}</dd>
            </div>
          )}</For>
        </dl>
      </div>

      <div class="mt-4 flex flex-col gap-1.5">
        <span class="text-xs font-medium text-muted-foreground">{__("Link")}</span>
        <div class="flex gap-2">
          <Input readonly value={absoluteUrl(file().src)} onFocus={(e) => e.currentTarget.select()} class="h-9 font-mono text-xs" />
          <Button variant="outline" size="sm" class="h-9 gap-1.5" onClick={() => props.onCopyUrl(file())}><CopyIcon class="h-4 w-4" />{__("Copy")}</Button>
        </div>
        <span class="text-xs text-muted-foreground">{__("Moving the file to another folder keeps this link.")}</span>
      </div>

      <div class="mt-5 flex flex-wrap items-center gap-2">
        <Show when={props.onDelete}>
          <Button variant="ghost" class="gap-1.5 text-destructive hover:text-destructive" onClick={props.onDelete}><Trash2Icon class="h-4 w-4" />{__("Delete")}</Button>
        </Show>
        <div class="ml-auto flex flex-wrap gap-2">
          <Button class="gap-1.5" variant="outline" onClick={() => window.open(file().src, "_blank", "noopener")}><ExternalLinkIcon class="h-4 w-4" />{__("Open")}</Button>
          <Button class="gap-1.5" variant="outline" onClick={() => props.onDownload(file())}><DownloadIcon class="h-4 w-4" />{__("Download")}</Button>
          <Show when={props.onMove}>
            <Button class="gap-1.5" onClick={props.onMove}><FolderInputIcon class="h-4 w-4" />{__("Move to…")}</Button>
          </Show>
        </div>
      </div>
    </Modal>
  );
}

/** Chooses the folder (of the same library) to move files into. */
export function MoveDialog(props: { names: string[]; tree: string[]; current: string | null; library: string; onClose: () => void; onMove: (path: string) => void }) {
  const [target, setTarget] = createSignal(props.current ?? "", { ownedWrite: true });
  const options = () => [{ path: "", name: props.library, depth: 0, root: true }, ...props.tree.map((path) => ({
    path,
    name: path.slice(path.lastIndexOf("/") + 1),
    depth: path.split("/").length,
    root: false,
  }))];

  return (
    <Modal
      open={true}
      size="sm"
      title={props.names.length === 1 ? __("Move {0}", props.names[0]) : __("Move {0} files", props.names.length)}
      hasFooter={false}
      onClose={props.onClose}
    >
      <div class="flex max-h-[50vh] flex-col gap-0.5 overflow-y-auto rounded-md border p-1" role="listbox" aria-label={__("Folders")}>
        <For each={options()}>{(option) => {
          const active = () => option.path === target();
          return (
            <button
              type="button"
              role="option"
              aria-selected={active() ? "true" : "false"}
              onClick={() => setTarget(option.path)}
              onDblClick={() => props.onMove(option.path)}
              class={cn("flex items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted", active() && "bg-primary/10 font-medium text-foreground")}
              style={{ "padding-left": `${0.5 + option.depth * 1.1}rem` }}
            >
              <Dynamic component={option.root ? HardDriveIcon : FolderIcon} class={cn("h-4 w-4 shrink-0", !option.root && "fill-amber-400/30 text-amber-500")} />
              <span class="truncate">{option.name}</span>
              <Show when={option.path === props.current}><span class="ml-auto text-xs text-muted-foreground">{__("Current")}</span></Show>
            </button>
          );
        }}</For>
      </div>
      <Show when={props.tree.length === 0}>
        <p class="mt-2 text-xs text-muted-foreground">{__("This library has no folders yet: create one with New folder.")}</p>
      </Show>
      <div class="mt-4 flex justify-end gap-2">
        <Button class="gap-1.5" variant="outline" onClick={props.onClose}>{__("Cancel")}</Button>
        <Button class="gap-1.5" disabled={props.current !== null && target() === props.current} onClick={() => props.onMove(target())}><FolderInputIcon class="h-4 w-4" />{__("Move here")}</Button>
      </div>
    </Modal>
  );
}


/**
 * Files about to be uploaded whose names the library already has. "Replace"
 * keeps the name (and the link: every record and page that uses the file
 * shows the new one); "Keep both" stores the new file under another name.
 */
export function ConflictDialog(props: { names: string[]; total: number; onChoose: (choice: "skip" | "keep" | "replace") => void; onClose: () => void }) {
  const shown = () => props.names.slice(0, 5);
  return (
    <Modal
      open={true}
      size="sm"
      title={props.names.length === 1 ? __("{0} already exists", props.names[0]) : __("{0} files already exist", props.names.length)}
      hasFooter={false}
      onClose={props.onClose}
    >
      <p class="text-sm text-muted-foreground">
        {props.names.length === 1
          ? __("This library already has a file with this name. Replacing it keeps its link, so records and pages that use it will show the new file.")
          : __("This library already has files with these names. Replacing them keeps their links, so records and pages that use them will show the new files.")}
      </p>
      <Show when={props.names.length > 1}>
        <ul class="mt-3 space-y-1 text-sm">
          <For each={shown()}>{(name) => <li class="truncate font-mono text-xs">{name}</li>}</For>
          <Show when={props.names.length > shown().length}>
            <li class="text-xs text-muted-foreground">{__("and {0} more", props.names.length - shown().length)}</li>
          </Show>
        </ul>
      </Show>
      <div class="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" class="gap-1.5" onClick={() => props.onChoose("skip")}>
          {props.total > props.names.length ? __("Skip these") : __("Cancel")}
        </Button>
        <Button variant="outline" class="gap-1.5" onClick={() => props.onChoose("keep")}><CopyPlusIcon class="h-4 w-4" />{__("Keep both")}</Button>
        <Button class="gap-1.5" onClick={() => props.onChoose("replace")}><RefreshCwIcon class="h-4 w-4" />{__("Replace")}</Button>
      </div>
    </Modal>
  );
}
