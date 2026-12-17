import { createEffect, createMemo, createSignal, For, Match, onSettled, Show, Switch, untrack } from "solid-js";
import { Dynamic } from "@solidjs/web";
import type { UploadQueue } from "./upload-queue";
import loopar from "loopar";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { Checkbox } from "@cn/components/ui/checkbox";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuGroup, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
} from "@cn/components/ui/dropdown-menu";
import {
  FolderIcon, FolderPlusIcon, UploadIcon, HardDriveIcon, PackageIcon, ChevronRightIcon, ChevronLeftIcon,
  LayoutGridIcon, ListIcon, SearchIcon, XIcon, MoreHorizontalIcon, EyeIcon, InfoIcon, FolderInputIcon,
  LinkIcon, DownloadIcon, Trash2Icon, PencilIcon, ArrowUpDownIcon, UploadCloudIcon, LockIcon, CheckIcon, Loader2Icon,
} from "@@tools/icons";
import { usePersist } from "@services/persist-state";
import { award } from "@context/permissions";
import { formatDateTime } from "@global/format";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { FileViewer } from "./file-viewer";
import { FileDetails, MoveDialog, ConflictDialog } from "./file-details";
import { useUploadQueue, UploadPanel } from "./upload-queue";
import { mapRow, fileSize, absoluteUrl, driveLabel, accepts, FileThumb, request } from "./explorer-shared";

const SORT_LABELS = { name: "Name", date: "Date", size: "Size" };

const locationOf = (data: Record<string, any> = {}) => ({
  app: data.drive || null,
  folder: data.folder || "",
  search: data.search || "",
  sort: data.sort || "name",
  order: data.order || "asc",
  page: data.pagination?.page || 1,
});

/** Where a new location starts: a new folder or library resets search and page. */
const moveTo = (current?, change?) => {
  const next = { ...current, ...change };
  if ("app" in change || "folder" in change) {
    next.search = change.search ?? "";
    next.page = change.page ?? 1;
  }
  if ("search" in change || "sort" in change || "order" in change) next.page = change.page ?? 1;
  return next;
};

export type ExplorerApi = { upload: () => void; newFolder: () => void; reload: () => void };

/**
 * File explorer over the File Manager libraries: the workspace's and each
 * app's, with virtual folders (moving a file never changes its URL).
 *
 *   data        the server's explorer payload (FileManager.browse)
 *   onNavigate  desk page: changes the URL (the server answers with new `data`);
 *               without it (a picker in a modal) the explorer loads by itself
 *   picker      { multiple, accept, onPick(files) }: choose files for a file input
 *   inlineActions  Upload / New folder in the explorer's toolbar (hosts without an app bar)
 *   onChange    ({ canUpload }) whenever the location changes (for the host's actions)
 *   api         receives { upload(), newFolder(), reload() }
 */
export function FileExplorer(props: {
  data?: Record<string, any>;
  onNavigate?: ((location: Record<string, any>) => void) | null;
  picker?: { multiple?: boolean; accept?: string; onPick?: (files: any[]) => void } | null;
  inlineActions?: boolean;
  onChange?: (state: { canUpload: boolean }) => void;
  api?: (api: ExplorerApi) => void;
}) {
  const picker = () => props.picker || null;
  const [data, setData] = createSignal<Record<string, any>>(untrack(() => props.data) || {}, { ownedWrite: true });
  const [loading, setLoading] = createSignal(false, { ownedWrite: true });
  const [view, setView] = usePersist("File Manager:explorer-view", "grid");
  const [selected, setSelected] = createSignal<Set<string>>(new Set(), { ownedWrite: true });
  const [anchor, setAnchor] = createSignal<number | null>(null, { ownedWrite: true });
  const [viewer, setViewer] = createSignal<number | null>(null, { ownedWrite: true });  // index in files
  const [details, setDetails] = createSignal<any>(null, { ownedWrite: true });           // file
  const [moving, setMoving] = createSignal<string[] | null>(null, { ownedWrite: true }); // names
  const [dropping, setDropping] = createSignal(false, { ownedWrite: true });
  const [searchText, setSearchText] = createSignal(untrack(() => props.data?.search) || "", { ownedWrite: true });
  const [conflict, setConflict] = createSignal<{ files: File[]; existing: string[]; target: any } | null>(null, { ownedWrite: true });
  let input!: HTMLInputElement;
  let dragDepth = 0;
  // A new listing clears the selection, except the files just uploaded: they come selected.
  let justUploaded: string[] | null = null;

  createEffect(() => props.data, (next) => { if (next) setData(next); });
  createEffect(data, (d) => {
    const names = justUploaded;
    justUploaded = null;
    setSelected(new Set<string>(names ? (d.files || []).map((f) => f.name).filter((n) => names.includes(n)) : []));
    setAnchor(null);
  });
  // The search box follows the location, not each answer (it may be ahead of it while typing).
  createEffect(() => [data().drive, data().folder], () => { setSearchText(untrack(() => data().search) || ""); });

  const location = () => locationOf(data());
  const files = createMemo(() => (data().files || []).map(mapRow));
  const folders = (): any[] => data().folders || [];
  const writable = () => data().writable !== false;
  const canUpload = () => writable() && award("File Manager", "upload");
  const canDelete = () => writable() && award("File Manager", "delete");
  const searching = () => !!data().search;

  createEffect(canUpload, (can) => { props.onChange?.({ canUpload: can }); });

  const load = (change: Record<string, any>) => {
    const next = moveTo(locationOf(data()), change);
    if (props.onNavigate) return props.onNavigate(next);
    setLoading(true);
    request("browse", {
      body: next,
      freeze: false,
      success: (r?) => { setLoading(false); if (r?.explorer) setData(r.explorer); },
      error: (message?) => { setLoading(false); loopar.throw(message); },
    });
  };

  const reload = () => {
    if (props.onNavigate) return loopar.refresh();
    load({});
  };

  // Search as you type (debounced).
  createEffect(searchText, (text) => {
    if (text.trim() === (untrack(data).search || "")) return;
    const timer = setTimeout(() => load({ search: text }), 350);
    return () => clearTimeout(timer);
  });

  const queue: UploadQueue = useUploadQueue({ onSettled: (names) => { justUploaded = names; reload(); } });

  /** Uploads into the current folder; names the library already has are asked about first. */
  const upload = (list?) => {
    const chosen: File[] = Array.from(list || []);
    if (!chosen.length) return;
    if (!canUpload()) return loopar.throw(__("You can't upload files here."));
    const target = { app: location().app, folder: location().folder };
    request("checkNames", {
      body: { app: target.app, names: chosen.map((f) => f.name) },
      freeze: false,
      success: (r?) => {
        const existing = r?.existing || [];
        if (!existing.length) return queue.add(chosen, { ...target, conflict: "keep" });
        setConflict({ files: chosen, existing, target });
      },
    });
  };

  const resolveConflict = (choice: string) => {
    const { files: chosen, existing, target } = conflict();
    setConflict(null);
    const clashing = chosen.filter((f) => existing.includes(f.name));
    const fresh = chosen.filter((f) => !existing.includes(f.name));
    queue.add(fresh, { ...target, conflict: "keep" });
    if (choice !== "skip") queue.add(clashing, { ...target, conflict: choice });
  };

  // Paste (⌘V / Ctrl+V) uploads the files on the clipboard: screenshots, copied files.
  onSettled(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!canUpload()) return;
      if ((e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable=true]")) return;
      const pasted: File[] = Array.from(e.clipboardData?.files || []);
      if (!pasted.length) return;
      e.preventDefault();
      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
      upload(pasted.map((file, i) => (/^image\.(png|jpe?g|gif|webp)$/i.test(file.name)
        ? new File([file], `pasted-${stamp}${pasted.length > 1 ? `-${i + 1}` : ""}.${file.name.split(".").pop()}`, { type: file.type })
        : file)));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  const newFolder = () => {
    if (!canUpload()) return;
    loopar.prompt({
      title: __("New folder"),
      label: __("Name"),
      placeholder: __("Untitled folder"),
      ok: (name?) => name && request("newFolder", { body: { app: location().app, folder: location().folder, name }, success: reload }),
    });
  };

  props.api?.({ upload: () => input?.click(), newFolder, reload });

  /* ---- selection ---- */
  const isPickable = (file) => !picker() || accepts(file, picker().accept);
  const single = () => !!picker() && !picker().multiple;

  const select = (file, index: number, e?) => {
    if (!isPickable(file)) return;
    const next = new Set(single() ? [] : selected());
    if (!single() && e?.shiftKey && anchor() !== null) {
      const [from, to] = [Math.min(anchor(), index), Math.max(anchor(), index)];
      files().slice(from, to + 1).filter(isPickable).forEach((f) => next.add(f.name));
    } else if (!single() && (e?.metaKey || e?.ctrlKey || e?.toggle)) {
      next.has(file.name) ? next.delete(file.name) : next.add(file.name);
      setAnchor(index);
    } else {
      if (selected().size === 1 && selected().has(file.name) && !picker()) next.clear();
      else { next.clear(); next.add(file.name); }
      setAnchor(index);
    }
    setSelected(next);
  };

  const selectedFiles = () => files().filter((f) => selected().has(f.name));
  const selectAll = (on: boolean) => setSelected(new Set<string>(on ? files().filter(isPickable).map((f) => f.name) : []));

  const pick = (list: any[]) => {
    const chosen = list.filter(isPickable);
    if (chosen.length) picker()?.onPick?.(single() ? chosen.slice(0, 1) : chosen);
  };

  const open = (file, index: number) => (picker() ? pick([file]) : setViewer(index));

  /* ---- actions ---- */
  const remove = (names: string[]) => {
    if (!names.length) return;
    const message = names.length === 1
      ? __("Delete {0}? Records and pages that use it will lose it.", names[0])
      : __("Delete {0} files? Records and pages that use them will lose them.", names.length);
    loopar.confirm(message, () => request("delete", { body: { app: location().app, names }, success: () => { setDetails(null); setViewer(null); reload(); } }));
  };

  const copyUrl = (file) => {
    navigator.clipboard?.writeText(absoluteUrl(file.src)).then(
      () => loopar.notify?.({ message: __("Link copied"), type: "success" }),
      () => loopar.throw(__("The link could not be copied")),
    );
  };

  const download = (file) => {
    const link = document.createElement("a");
    link.href = file.src;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const renameFolder = (folder) => loopar.prompt({
    title: __("Rename folder"),
    label: __("Name"),
    initialValue: folder.name,
    ok: (name?) => name && name !== folder.name && request("renameFolder", { body: { app: location().app, folder: folder.path, name }, success: reload }),
  });

  const deleteFolder = (folder) => loopar.confirm(
    __("Delete the folder {0}? Only empty folders can be deleted.", folder.name),
    () => request("deleteFolder", { body: { app: location().app, folder: folder.path }, success: reload }),
  );

  const move = (names: string[], folder: string) => request("moveFiles", {
    body: { app: location().app, names, folder },
    success: () => { setMoving(null); setDetails(null); reload(); },
  });

  const fileActions = { open, view: (i: number) => setViewer(i), details: setDetails, move: (f) => setMoving([f.name]), copyUrl, download, remove: (f) => remove([f.name]), pick };

  /* ---- keyboard ---- */
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest?.("input, textarea, [role=menu]")) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && !single()) {
      e.preventDefault();
      selectAll(true);
    } else if (e.key === "Escape" && selected().size) {
      setSelected(new Set<string>());
    } else if (e.key === "Enter" && selectedFiles().length) {
      e.preventDefault();
      picker() ? pick(selectedFiles()) : setViewer(files().indexOf(selectedFiles()[0]));
    } else if ((e.key === "Delete" || e.key === "Backspace") && selectedFiles().length && canDelete() && !picker()) {
      e.preventDefault();
      remove(selectedFiles().map((f) => f.name));
    }
  };

  /* ---- drop to upload ---- */
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types || []).includes("Files");
  const onDragEnter = (e: DragEvent) => { if (!canUpload() || !hasFiles(e)) return; e.preventDefault(); dragDepth++; setDropping(true); };
  const onDragOver = (e: DragEvent) => { if (canUpload() && hasFiles(e)) e.preventDefault(); };
  const onDragLeave = (e: DragEvent) => { if (!canUpload() || !hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) setDropping(false); };
  const onDrop = (e: DragEvent) => { if (!canUpload() || !hasFiles(e)) return; e.preventDefault(); dragDepth = 0; setDropping(false); upload(e.dataTransfer.files); };

  const drives = (): any[] => data().drives || [];
  const empty = () => !folders().length && !files().length;
  const shared = {
    get files() { return files(); },
    get folders() { return folders(); },
    get selected() { return selected(); },
    select,
    selectAll,
    open,
    isPickable,
    get picker() { return picker(); },
    get canDelete() { return canDelete(); },
    get writable() { return canUpload(); },
    get searching() { return searching(); },
    actions: fileActions,
    openFolder: (f) => load({ folder: f.path }),
    renameFolder,
    deleteFolder,
  };

  return (
    <div class="flex min-h-[60vh] w-full gap-4" onKeyDown={onKeyDown}>
      <input ref={input} type="file" multiple class="hidden" accept={picker()?.accept || undefined}
        onChange={(e) => { upload(e.currentTarget.files); e.currentTarget.value = ""; }} />

      {/* Libraries */}
      <nav aria-label={__("Libraries")} class="hidden w-52 shrink-0 flex-col gap-0.5 md:flex">
        <DriveButton drive={drives()[0] || { app: null }} active={!location().app} onClick={() => load({ app: null, folder: "" })} />
        <Show when={drives().length > 1}>
          <div class="px-2 pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">{__("Apps")}</div>
        </Show>
        <div class="flex max-h-[65vh] flex-col gap-0.5 overflow-y-auto">
          <For each={drives().slice(1)}>{(drive) => (
            <DriveButton drive={drive} active={location().app === drive.app} onClick={() => load({ app: drive.app, folder: "" })} />
          )}</For>
        </div>
      </nav>

      <div class="relative flex min-w-0 flex-1 flex-col gap-3" tabindex={-1}
        onDragEnter={onDragEnter} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
        {/* Toolbar */}
        <div class="flex flex-wrap items-center gap-2">
          <select
            class="h-9 rounded-md border bg-background px-2 text-sm md:hidden"
            value={location().app || ""}
            onChange={(e) => load({ app: e.currentTarget.value || null, folder: "" })}
            aria-label={__("Library")}
          >
            <For each={drives()}>{(d) => <option value={d.app || ""}>{driveLabel(d.app)}</option>}</For>
          </select>
          <Breadcrumb app={location().app} path={data().path || []} onGo={(folder) => load({ folder })} />
          <div class="ml-auto flex items-center gap-2">
            <div class="relative">
              <SearchIcon class="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchText()}
                onInput={(e) => setSearchText(e.currentTarget.value)}
                placeholder={location().folder ? __("Search in this folder") : __("Search")}
                class="h-9 w-44 pl-8 pr-7 lg:w-56"
                aria-label={__("Search files")}
              />
              <Show when={searchText()}>
                <button type="button" class="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setSearchText("")} aria-label={__("Clear search")}>
                  <XIcon class="h-4 w-4" />
                </button>
              </Show>
            </div>
            <Show when={props.inlineActions && canUpload()}>
              <Button variant="outline" size="sm" class="h-9 gap-1.5" onClick={newFolder} title={__("New folder")}><FolderPlusIcon class="h-4 w-4" /><span class="max-lg:hidden">{__("New folder")}</span></Button>
              <Button variant="outline" size="sm" class="h-9 gap-1.5" onClick={() => input?.click()} title={__("Upload")}><UploadIcon class="h-4 w-4" /><span class="max-lg:hidden">{__("Upload")}</span></Button>
            </Show>
            <SortMenu sort={location().sort} order={location().order} onChange={(change) => load(change)} />
            <div class="flex rounded-md border p-0.5" role="group" aria-label={__("View")}>
              <Button variant={view() === "grid" ? "secondary" : "ghost"} size="icon" class="h-7 w-7 gap-1.5" onClick={() => setView("grid")} aria-label={__("Grid")} title={__("Grid")}><LayoutGridIcon class="h-4 w-4" /></Button>
              <Button variant={view() === "list" ? "secondary" : "ghost"} size="icon" class="h-7 w-7 gap-1.5" onClick={() => setView("list")} aria-label={__("List")} title={__("List")}><ListIcon class="h-4 w-4" /></Button>
            </div>
          </div>
        </div>

        <Show when={!writable()}>
          <div class="flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
            <LockIcon class="h-3.5 w-3.5" />{__("App files are read-only here: they change in development and are deployed with the app.")}
          </div>
        </Show>

        {/* Status / selection bar: always there, so selecting never moves the items (double-click keeps its target). */}
        <div class={cn("flex h-10 items-center gap-2 rounded-md border px-3 text-sm", selected().size ? "bg-muted/40" : "border-transparent text-muted-foreground")}>
          <Show
            when={selected().size}
            fallback={<span>{itemsLabel((data().pagination?.totalRecords) ?? (folders().length + files().length))}</span>}
          >
            <span class="font-medium">{__("{0} selected", selected().size)}</span>
            <div class="ml-auto flex items-center gap-1">
              <Show
                when={picker()}
                fallback={
                  <>
                    <Show when={selectedFiles().length === 1}>
                      <Button variant="ghost" size="sm" class="h-7 gap-1.5" onClick={() => setViewer(files().indexOf(selectedFiles()[0]))}><EyeIcon class="h-4 w-4" />{__("Open")}</Button>
                    </Show>
                    <Show when={canUpload()}>
                      <Button variant="ghost" size="sm" class="h-7 gap-1.5" onClick={() => setMoving(selectedFiles().map((f) => f.name))}><FolderInputIcon class="h-4 w-4" />{__("Move")}</Button>
                    </Show>
                    <Show when={canDelete()}>
                      <Button variant="ghost" size="sm" class="h-7 gap-1.5 text-destructive hover:text-destructive" onClick={() => remove(selectedFiles().map((f) => f.name))}><Trash2Icon class="h-4 w-4" />{__("Delete")}</Button>
                    </Show>
                  </>
                }
              >
                <Button size="sm" class="h-7 gap-1.5" onClick={() => pick(selectedFiles())}><CheckIcon class="h-4 w-4" />{__("Select")}</Button>
              </Show>
              <Button variant="ghost" size="icon" class="h-7 w-7 gap-1.5" onClick={() => setSelected(new Set<string>())} aria-label={__("Clear selection")}><XIcon class="h-4 w-4" /></Button>
            </div>
          </Show>
        </div>

        {/* Content */}
        <div class={cn("min-h-40 flex-1 transition-opacity", loading() && "pointer-events-none opacity-50")}
          onClick={(e) => { if (e.target === e.currentTarget) setSelected(new Set<string>()); }}>
          <Switch fallback={<GridView {...shared} />}>
            <Match when={empty()}><EmptyState searching={searching()} writable={canUpload()} /></Match>
            <Match when={view() === "list"}><ListView {...shared} /></Match>
          </Switch>
        </div>

        <Pager pagination={data().pagination} onPage={(page) => load({ page })} />

        <Show when={loading()}><Loader2Icon class="absolute right-3 top-14 h-5 w-5 animate-spin text-muted-foreground" /></Show>

        <Show when={dropping()}>
          <div class="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary bg-background/80 text-sm font-medium">
            <UploadCloudIcon class="h-10 w-10 text-primary" />
            {__("Drop to upload to {0}", data().path?.length ? data().path[data().path.length - 1] : driveLabel(location().app))}
          </div>
        </Show>
      </div>

      <Show when={viewer() !== null && files()[viewer()]}>
        <FileViewer
          files={files()}
          index={viewer()}
          onIndex={setViewer}
          onClose={() => setViewer(null)}
          onDetails={(file) => setDetails(file)}
          onDownload={download}
          onCopyUrl={copyUrl}
          onDelete={canDelete() && !picker() ? (file) => remove([file.name]) : null}
          onPick={picker() ? (file) => { setViewer(null); pick([file]); } : null}
        />
      </Show>
      <Show when={details()}>
        <FileDetails
          file={details()}
          library={driveLabel(location().app)}
          onClose={() => setDetails(null)}
          onCopyUrl={copyUrl}
          onDownload={download}
          onMove={canUpload() && !picker() ? () => setMoving([details().name]) : null}
          onDelete={canDelete() && !picker() ? () => remove([details().name]) : null}
        />
      </Show>
      <UploadPanel queue={queue} />
      <Show when={conflict()}>
        <ConflictDialog
          names={conflict().existing}
          total={conflict().files.length}
          onChoose={resolveConflict}
          onClose={() => setConflict(null)}
        />
      </Show>
      <Show when={moving()}>
        <MoveDialog
          names={moving()}
          tree={data().tree || []}
          current={moving().length === 1 ? (files().find((f) => f.name === moving()[0])?.folder ?? location().folder) : null}
          library={driveLabel(location().app)}
          onClose={() => setMoving(null)}
          onMove={(folder) => move(moving(), folder)}
        />
      </Show>
    </div>
  );
}

function DriveButton(props: { drive: any; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      class={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted",
        props.active ? "bg-muted font-medium text-foreground" : "text-muted-foreground",
      )}
      aria-current={props.active ? "page" : undefined}
    >
      <Dynamic component={props.drive.app ? PackageIcon : HardDriveIcon} class="h-4 w-4 shrink-0" />
      <span class="truncate">{driveLabel(props.drive.app)}</span>
      <Show when={props.drive.writable === false}><LockIcon class="ml-auto h-3 w-3 shrink-0 opacity-60" aria-label={__("Read-only")} /></Show>
    </button>
  );
}

function Breadcrumb(props: { app: string | null; path: string[]; onGo: (folder: string) => void }) {
  return (
    <nav aria-label={__("Folder")} class="flex min-w-0 items-center gap-0.5 text-sm">
      <button type="button" onClick={() => props.onGo("")} class={cn("flex items-center gap-1.5 rounded px-1.5 py-1 hover:bg-muted", !props.path.length && "font-medium")}>
        <Dynamic component={props.app ? PackageIcon : HardDriveIcon} class="h-4 w-4" />
        <span class="max-w-40 truncate">{driveLabel(props.app)}</span>
      </button>
      <For each={props.path}>{(segment, i) => (
        <span class="flex min-w-0 items-center gap-0.5">
          <ChevronRightIcon class="h-4 w-4 shrink-0 text-muted-foreground" />
          <button
            type="button"
            onClick={() => props.onGo(props.path.slice(0, i() + 1).join("/"))}
            class={cn("max-w-40 truncate rounded px-1.5 py-1 hover:bg-muted", i() === props.path.length - 1 && "font-medium")}
          >
            {segment}
          </button>
        </span>
      )}</For>
    </nav>
  );
}

function SortMenu(props: { sort: string; order: string; onChange: (change: Record<string, string>) => void }) {
  return (
    <DropdownMenu modal={false} placement="bottom-end">
      <DropdownMenuTrigger as={Button} variant="outline" size="sm" class="h-9 gap-1.5" title={__("Sort")}>
        <ArrowUpDownIcon class="h-4 w-4" /><span class="max-xl:hidden">{__(SORT_LABELS[props.sort] || "Name")}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent class="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{__("Sort by")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={props.sort} onChange={(value) => props.onChange({ sort: value })}>
            <For each={Object.entries(SORT_LABELS)}>{([key, label]) => <DropdownMenuRadioItem value={key}>{__(label)}</DropdownMenuRadioItem>}</For>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={props.order} onChange={(value) => props.onChange({ order: value })}>
          <DropdownMenuRadioItem value="asc">{__("Ascending")}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="desc">{__("Descending")}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const menuItem = "gap-2 [&_svg]:h-4 [&_svg]:w-4";

function FileMenu(props: { file: any; index: number; picker: any; canDelete: boolean; writable: boolean; actions: Record<string, any>; class?: string }) {
  return (
    <DropdownMenu modal={false} placement="bottom-end">
      <DropdownMenuTrigger as={Button} variant="ghost" size="icon" class={cn("h-7 w-7 gap-1.5", props.class)} aria-label={__("File actions")}
        onClick={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()}>
        <MoreHorizontalIcon class="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent class="w-48" onClick={(e) => e.stopPropagation()}>
        <Show when={props.picker}>
          <DropdownMenuItem class={menuItem} onSelect={() => props.actions.pick([props.file])}><CheckIcon />{__("Select")}</DropdownMenuItem>
        </Show>
        <DropdownMenuItem class={menuItem} onSelect={() => props.actions.view(props.index)}><EyeIcon />{__("Preview")}</DropdownMenuItem>
        <DropdownMenuItem class={menuItem} onSelect={() => props.actions.details(props.file)}><InfoIcon />{__("Details")}</DropdownMenuItem>
        <Show when={props.writable && !props.picker}>
          <DropdownMenuItem class={menuItem} onSelect={() => props.actions.move(props.file)}><FolderInputIcon />{__("Move to…")}</DropdownMenuItem>
        </Show>
        <DropdownMenuSeparator />
        <DropdownMenuItem class={menuItem} onSelect={() => props.actions.copyUrl(props.file)}><LinkIcon />{__("Copy link")}</DropdownMenuItem>
        <DropdownMenuItem class={menuItem} onSelect={() => props.actions.download(props.file)}><DownloadIcon />{__("Download")}</DropdownMenuItem>
        <Show when={props.canDelete && !props.picker}>
          <DropdownMenuSeparator />
          <DropdownMenuItem class={cn(menuItem, "text-destructive focus:text-destructive")} onSelect={() => props.actions.remove(props.file)}><Trash2Icon />{__("Delete")}</DropdownMenuItem>
        </Show>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FolderMenu(props: { folder: any; writable: boolean; canDelete: boolean; openFolder: (f: any) => void; renameFolder: (f: any) => void; deleteFolder: (f: any) => void; class?: string }) {
  return (
    <DropdownMenu modal={false} placement="bottom-end">
      <DropdownMenuTrigger as={Button} variant="ghost" size="icon" class={cn("h-7 w-7 gap-1.5", props.class)} aria-label={__("Folder actions")} onClick={(e) => e.stopPropagation()}>
        <MoreHorizontalIcon class="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent class="w-44" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem class={menuItem} onSelect={() => props.openFolder(props.folder)}><FolderIcon />{__("Open")}</DropdownMenuItem>
        <Show when={props.writable}>
          <DropdownMenuItem class={menuItem} onSelect={() => props.renameFolder(props.folder)}><PencilIcon />{__("Rename")}</DropdownMenuItem>
        </Show>
        <Show when={props.canDelete}>
          <DropdownMenuSeparator />
          <DropdownMenuItem class={cn(menuItem, "text-destructive focus:text-destructive")} onSelect={() => props.deleteFolder(props.folder)}><Trash2Icon />{__("Delete")}</DropdownMenuItem>
        </Show>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const itemsLabel = (n?) => (n === 1 ? __("1 item") : __("{0} items", n));
const hoverReveal = "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 data-[expanded]:opacity-100";

type ViewProps = {
  files: any[];
  folders: any[];
  selected: Set<string>;
  select: (file: any, index: number, e?: any) => void;
  selectAll: (on: boolean) => void;
  open: (file: any, index: number) => void;
  isPickable: (file: any) => boolean;
  picker: any;
  canDelete: boolean;
  writable: boolean;
  searching: boolean;
  actions: Record<string, any>;
  openFolder: (folder: any) => void;
  renameFolder: (folder: any) => void;
  deleteFolder: (folder: any) => void;
};

function GridView(props: ViewProps) {
  const grid = { "grid-template-columns": "repeat(auto-fill, minmax(min(100%, 8.5rem), 1fr))" };
  return (
    <div class="flex flex-col gap-5">
      <Show when={props.folders.length > 0}>
        <div class="grid gap-3" style={grid}>
          <For each={props.folders}>{(folder) => (
            <div
              role="button"
              tabindex={0}
              onClick={() => props.openFolder(folder)}
              onKeyDown={(e) => { if (e.key === "Enter") props.openFolder(folder); }}
              class="group relative flex cursor-pointer items-center gap-2.5 rounded-lg border bg-card p-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title={folder.path}
            >
              <FolderIcon class="h-8 w-8 shrink-0 fill-amber-400/30 text-amber-500" />
              <div class="min-w-0 flex-1">
                <div class="truncate text-sm font-medium">{folder.name}</div>
                <div class="truncate text-xs text-muted-foreground">{props.searching && folder.parent ? folder.parent : itemsLabel(folder.items)}</div>
              </div>
              <Show when={props.writable || props.canDelete}>
                <FolderMenu folder={folder} writable={props.writable} canDelete={props.canDelete} openFolder={props.openFolder} renameFolder={props.renameFolder} deleteFolder={props.deleteFolder}
                  class={cn("absolute right-1 top-1", hoverReveal)} />
              </Show>
            </div>
          )}</For>
        </div>
      </Show>
      <Show when={props.files.length > 0}>
        <div class="grid gap-3" style={grid}>
          <For each={props.files}>{(file, index) => {
            const isSelected = () => props.selected.has(file.name);
            const pickable = () => props.isPickable(file);
            return (
              <div
                role="option"
                aria-selected={isSelected() ? "true" : "false"}
                aria-disabled={!pickable() ? "true" : undefined}
                tabindex={0}
                onClick={(e) => (e.detail === 2 ? pickable() && props.open(file, index()) : props.select(file, index(), e))}
                onKeyDown={(e) => { if (e.key === " ") { e.preventDefault(); props.select(file, index(), { toggle: true }); } }}
                class={cn(
                  "group relative flex cursor-pointer select-none flex-col overflow-hidden rounded-lg border bg-card transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected() ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-foreground/20",
                  !pickable() && "cursor-not-allowed opacity-40",
                )}
                title={file.name}
              >
                {/* The image is laid out absolutely: its own size never stretches the card. */}
                <div class="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-muted/40">
                  <FileThumb file={file} class="absolute inset-0 p-2" />
                </div>
                <div class="flex min-w-0 flex-col gap-0.5 border-t px-2 py-1.5">
                  <span class="truncate text-xs font-medium">{file.name}</span>
                  <span class="flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                    <span class="truncate">{props.searching && file.folder ? file.folder : fileSize(file.size)}</span>
                    <span class="uppercase">{file.extention}</span>
                  </span>
                </div>
                <Show when={pickable()}>
                  <span class={cn("absolute left-1.5 top-1.5 rounded bg-card", isSelected() ? "opacity-100" : hoverReveal)} onClick={(e) => e.stopPropagation()}>
                    <Checkbox class="h-4 w-4" checked={isSelected()} onCheckedChange={() => props.select(file, index(), { toggle: true })} aria-label={__("Select {0}", file.name)} />
                  </span>
                </Show>
                <FileMenu file={file} index={index()} picker={props.picker} canDelete={props.canDelete} writable={props.writable} actions={props.actions}
                  class={cn("absolute right-1 top-1 bg-card/80 backdrop-blur", hoverReveal)} />
              </div>
            );
          }}</For>
        </div>
      </Show>
    </div>
  );
}

function ListView(props: ViewProps) {
  const all = () => props.files.filter(props.isPickable);
  const allSelected = () => all().length > 0 && all().every((f) => props.selected.has(f.name));
  const multiple = () => !props.picker || props.picker.multiple;

  return (
    <div class="overflow-x-auto rounded-lg border">
      <table class="w-full text-sm">
        <thead class="bg-muted/40 text-xs text-muted-foreground">
          <tr class="border-b">
            <th class="w-9 px-3 py-2 text-left">
              <Show when={multiple()}>
                <Checkbox class="h-4 w-4" checked={allSelected()} onCheckedChange={() => props.selectAll(!allSelected())} aria-label={__("Select all")} />
              </Show>
            </th>
            <th class="w-full px-2 py-2 text-left font-medium">{__("Name")}</th>
            <Show when={props.searching}><th class="px-2 py-2 text-left font-medium max-md:hidden">{__("Folder")}</th></Show>
            <th class="whitespace-nowrap px-2 py-2 text-right font-medium">{__("Size")}</th>
            <th class="w-20 px-2 py-2 text-left font-medium max-sm:hidden">{__("Type")}</th>
            <th class="whitespace-nowrap px-2 py-2 text-left font-medium max-lg:hidden">{__("Modified")}</th>
            <th class="w-10" />
          </tr>
        </thead>
        <tbody>
          <For each={props.folders}>{(folder) => (
            <tr class="group cursor-pointer border-b last:border-0 hover:bg-muted/50" onClick={() => props.openFolder(folder)}>
              <td class="px-3 py-1.5" />
              <td class="px-2 py-1.5">
                <span class="flex items-center gap-2.5">
                  <FolderIcon class="h-5 w-5 shrink-0 fill-amber-400/30 text-amber-500" />
                  <span class="truncate font-medium">{folder.name}</span>
                </span>
              </td>
              <Show when={props.searching}><td class="px-2 py-1.5 text-muted-foreground max-md:hidden">{folder.parent || "/"}</td></Show>
              <td class="whitespace-nowrap px-2 py-1.5 text-right text-muted-foreground">{itemsLabel(folder.items)}</td>
              <td class="px-2 py-1.5 text-muted-foreground max-sm:hidden">{__("Folder")}</td>
              <td class="px-2 py-1.5 max-lg:hidden" />
              <td class="px-1 py-1 text-right">
                <Show when={props.writable || props.canDelete}>
                  <FolderMenu folder={folder} writable={props.writable} canDelete={props.canDelete} openFolder={props.openFolder} renameFolder={props.renameFolder} deleteFolder={props.deleteFolder} class={hoverReveal} />
                </Show>
              </td>
            </tr>
          )}</For>
          <For each={props.files}>{(file, index) => {
            const isSelected = () => props.selected.has(file.name);
            const pickable = () => props.isPickable(file);
            return (
              <tr
                aria-selected={isSelected() ? "true" : "false"}
                onClick={(e) => (e.detail === 2 ? pickable() && props.open(file, index()) : props.select(file, index(), e))}
                class={cn("group cursor-pointer select-none border-b last:border-0", isSelected() ? "bg-primary/10" : "hover:bg-muted/50", !pickable() && "cursor-not-allowed opacity-40")}
              >
                <td class="px-3 py-1.5" onClick={(e) => e.stopPropagation()}>
                  <Show when={pickable()}>
                    <Checkbox class="h-4 w-4" checked={isSelected()} onCheckedChange={() => props.select(file, index(), { toggle: true })} aria-label={__("Select {0}", file.name)} />
                  </Show>
                </td>
                <td class="max-w-0 px-2 py-1.5">
                  <span class="flex min-w-0 items-center gap-2.5">
                    <span class="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded border bg-muted/40">
                      <FileThumb file={file} iconClass="h-4 w-4" />
                    </span>
                    <span class="truncate" title={file.name}>{file.name}</span>
                  </span>
                </td>
                <Show when={props.searching}><td class="px-2 py-1.5 text-muted-foreground max-md:hidden">{file.folder || "/"}</td></Show>
                <td class="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-muted-foreground">{fileSize(file.size)}</td>
                <td class="px-2 py-1.5 uppercase text-muted-foreground max-sm:hidden">{file.extention}</td>
                <td class="whitespace-nowrap px-2 py-1.5 text-muted-foreground max-lg:hidden">{file.created_at ? formatDateTime(file.created_at, "short") : "—"}</td>
                <td class="px-1 py-1 text-right">
                  <FileMenu file={file} index={index()} picker={props.picker} canDelete={props.canDelete} writable={props.writable} actions={props.actions} class={hoverReveal} />
                </td>
              </tr>
            );
          }}</For>
        </tbody>
      </table>
    </div>
  );
}

function EmptyState(props: { searching: boolean; writable: boolean }) {
  return (
    <div class="flex h-full min-h-60 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
      <Show when={props.searching} fallback={<FolderIcon class="h-10 w-10 opacity-40" />}><SearchIcon class="h-8 w-8 opacity-50" /></Show>
      <span class="font-medium text-foreground">{props.searching ? __("No files match your search") : __("This folder is empty")}</span>
      <Show when={!props.searching && props.writable}><span>{__("Drag files here or use Upload.")}</span></Show>
    </div>
  );
}

function Pager(props: { pagination: any; onPage: (page: number) => void }) {
  const p = () => props.pagination;
  return (
    <Show when={p() && p().totalPages > 1}>
      <div class="flex items-center justify-end gap-2 text-sm text-muted-foreground">
        <span>{__("{0}–{1} of {2}", [(p().page - 1) * p().pageSize + 1, Math.min(p().page * p().pageSize, p().totalRecords), p().totalRecords])}</span>
        <Button variant="outline" size="icon" class="h-8 w-8 gap-1.5" disabled={p().page <= 1} onClick={() => props.onPage(p().page - 1)} aria-label={__("Previous page")}><ChevronLeftIcon class="h-4 w-4" /></Button>
        <Button variant="outline" size="icon" class="h-8 w-8 gap-1.5" disabled={p().page >= p().totalPages} onClick={() => props.onPage(p().page + 1)} aria-label={__("Next page")}><ChevronRightIcon class="h-4 w-4" /></Button>
      </div>
    </Show>
  );
}
