import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import loopar from "loopar";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { Checkbox } from "@cn/components/ui/checkbox";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
} from "@cn/components/ui/dropdown-menu";
import {
  FolderIcon, FolderPlusIcon, UploadIcon, HardDriveIcon, PackageIcon, ChevronRightIcon, ChevronLeftIcon,
  LayoutGridIcon, ListIcon, SearchIcon, XIcon, MoreHorizontalIcon, EyeIcon, InfoIcon, FolderInputIcon,
  LinkIcon, DownloadIcon, Trash2Icon, PencilIcon, ArrowUpDownIcon, UploadCloudIcon, LockIcon, CheckIcon, Loader2Icon,
} from "lucide-react";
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

/**
 * File explorer over the File Manager libraries: the workspace's and each
 * app's, with virtual folders (moving a file never changes its URL).
 *
 *   data        the server's explorer payload (FileManager.browse)
 *   onNavigate  desk page: changes the URL (the server answers with new `data`);
 *               without it (a picker in a modal) the explorer loads by itself
 *   picker      { multiple, accept, onPick(files), library }: choose files for a
 *               file input; `library` ({ app } or { module }) is where it opens
 *   inlineActions  Upload / New folder in the explorer's toolbar (hosts without an app bar)
 *   onChange    ({ canUpload }) whenever the location changes (for the host's actions)
 *   ref         { upload(), newFolder(), reload() }
 */
export function FileExplorer({ data: initial, onNavigate, picker = null, inlineActions = false, onChange, ref }: Record<string, any>) {
  const [data, setData] = useState(initial || {});
  const [loading, setLoading] = useState(false);
  const [view, setView] = usePersist("File Manager:explorer-view", "grid");
  const [selected, setSelected] = useState(() => new Set<any>());
  const [anchor, setAnchor] = useState(null);
  const [viewer, setViewer] = useState(null);       // index in files
  const [details, setDetails] = useState(null);     // file
  const [moving, setMoving] = useState(null);       // names
  const [dropping, setDropping] = useState(false);
  const [searchText, setSearchText] = useState(initial?.search || "");
  const inputRef = useRef(null);
  const dragDepth = useRef(0);

  useEffect(() => { if (initial) setData(initial); }, [initial]);
  // A new listing clears the selection, except the files just uploaded: they come selected.
  const justUploaded = useRef(null);
  useEffect(() => {
    const names = justUploaded.current;
    justUploaded.current = null;
    setSelected(new Set(names ? (data.files || []).map((f) => f.name).filter((n) => names.includes(n)) : []));
    setAnchor(null);
  }, [data]);
  // The search box follows the location, not each answer (it may be ahead of it while typing).
  useEffect(() => { setSearchText(data.search || ""); }, [data.drive, data.folder]);

  const location = locationOf(data);
  const files = useMemo(() => (data.files || []).map(mapRow), [data.files]);
  const folders = data.folders || [];
  const writable = data.writable !== false;
  const canUpload = writable && award("File Manager", "upload");
  const canDelete = writable && award("File Manager", "delete");
  const searching = !!data.search;

  useEffect(() => { onChange?.({ canUpload }); }, [canUpload]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback((change?) => {
    const next = moveTo(locationOf(data), change);
    if (onNavigate) return onNavigate(next);
    setLoading(true);
    request("browse", {
      body: next,
      freeze: false,
      success: (r?) => { setLoading(false); r?.explorer && setData(r.explorer); },
      error: (message?) => { setLoading(false); loopar.throw(message); },
    });
  }, [data, onNavigate]);

  // A picker opens at its opener's library (the app of the document being edited).
  useEffect(() => {
    const library = picker?.library;
    if (!library || onNavigate || !(library.app || library.module)) return;
    if (library.app && library.app === data.drive) return;
    setLoading(true);
    request("browse", {
      body: { ...library, folder: "" },
      freeze: false,
      success: (r?) => { setLoading(false); r?.explorer && setData(r.explorer); },
      error: () => setLoading(false),
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => {
    if (onNavigate) return loopar.refresh();
    load({});
  }, [onNavigate, load]);

  // Search as you type (debounced).
  useEffect(() => {
    if (searchText.trim() === (data.search || "")) return;
    const timer = setTimeout(() => load({ search: searchText }), 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  const [conflict, setConflict] = useState(null);   // { files, existing, target }
  const queue = useUploadQueue({ onSettled: (names?) => { justUploaded.current = names; reload(); } });

  /** Uploads into the current folder; names the library already has are asked about first. */
  const upload = useCallback((list?) => {
    const chosen: any[] = Array.from(list || []);
    if (!chosen.length) return;
    if (!canUpload) return loopar.throw(__("You can't upload files here."));
    const target = { app: location.app, folder: location.folder };
    request("checkNames", {
      body: { app: target.app, names: chosen.map((f) => f.name) },
      freeze: false,
      success: (r?) => {
        const existing = r?.existing || [];
        if (!existing.length) return queue.add(chosen, { ...target, conflict: "keep" });
        setConflict({ files: chosen, existing, target });
      },
    });
  }, [canUpload, location.app, location.folder, queue.add]);

  const resolveConflict = (choice?) => {
    const { files: chosen, existing, target } = conflict;
    setConflict(null);
    const clashing = chosen.filter((f) => existing.includes(f.name));
    const fresh = chosen.filter((f) => !existing.includes(f.name));
    queue.add(fresh, { ...target, conflict: "keep" });
    if (choice !== "skip") queue.add(clashing, { ...target, conflict: choice });
  };

  // Paste (⌘V / Ctrl+V) uploads the files on the clipboard: screenshots, copied files.
  useEffect(() => {
    if (!canUpload) return;
    const onPaste = (e?) => {
      if (e.target?.closest?.("input, textarea, [contenteditable=true]")) return;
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
  }, [canUpload, upload]);

  const newFolder = useCallback(() => {
    if (!canUpload) return;
    loopar.prompt({
      title: __("New folder"),
      label: __("Name"),
      placeholder: __("Untitled folder"),
      ok: (name?) => name && request("newFolder", { body: { app: location.app, folder: location.folder, name }, success: reload }),
    });
  }, [canUpload, location.app, location.folder, reload]);

  useImperativeHandle(ref, () => ({ upload: () => inputRef.current?.click(), newFolder, reload }), [newFolder, reload]);

  /* ---- selection ---- */
  const isPickable = (file?) => !picker || accepts(file, picker.accept);
  const single = picker && !picker.multiple;

  const select = (file?, index?, e?) => {
    if (!isPickable(file)) return;
    const next = new Set(single ? [] : selected);
    if (!single && e?.shiftKey && anchor !== null) {
      const [from, to] = [Math.min(anchor, index), Math.max(anchor, index)];
      files.slice(from, to + 1).filter(isPickable).forEach((f) => next.add(f.name));
    } else if (!single && (e?.metaKey || e?.ctrlKey || e?.toggle)) {
      next.has(file.name) ? next.delete(file.name) : next.add(file.name);
      setAnchor(index);
    } else {
      if (selected.size === 1 && selected.has(file.name) && !picker) next.clear();
      else { next.clear(); next.add(file.name); }
      setAnchor(index);
    }
    setSelected(next);
  };

  const selectedFiles = files.filter((f) => selected.has(f.name));
  const selectAll = (on?) => setSelected(new Set(on ? files.filter(isPickable).map((f) => f.name) : []));

  const pick = (list?) => {
    const chosen = list.filter(isPickable);
    if (chosen.length) picker?.onPick?.(single ? chosen.slice(0, 1) : chosen);
  };

  const open = (file?, index?) => (picker ? pick([file]) : setViewer(index));

  /* ---- actions ---- */
  const remove = (names?) => {
    if (!names.length) return;
    const message = names.length === 1
      ? __("Delete {0}? Records and pages that use it will lose it.", names[0])
      : __("Delete {0} files? Records and pages that use them will lose them.", names.length);
    loopar.confirm(message, () => request("delete", { body: { app: location.app, names }, success: () => { setDetails(null); setViewer(null); reload(); } }));
  };

  const copyUrl = (file?) => {
    navigator.clipboard?.writeText(absoluteUrl(file.src)).then(
      () => loopar.notify?.({ message: __("Link copied"), type: "success" }),
      () => loopar.throw(__("The link could not be copied")),
    );
  };

  const download = (file?) => {
    const link = document.createElement("a");
    link.href = file.src;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const renameFolder = (folder?) => loopar.prompt({
    title: __("Rename folder"),
    label: __("Name"),
    initialValue: folder.name,
    ok: (name?) => name && name !== folder.name && request("renameFolder", { body: { app: location.app, folder: folder.path, name }, success: reload }),
  });

  const deleteFolder = (folder?) => loopar.confirm(
    __("Delete the folder {0}? Only empty folders can be deleted.", folder.name),
    () => request("deleteFolder", { body: { app: location.app, folder: folder.path }, success: reload }),
  );

  const move = (names?, folder?) => request("moveFiles", {
    body: { app: location.app, names, folder },
    success: () => { setMoving(null); setDetails(null); reload(); },
  });

  const fileActions = { open, view: (i?) => setViewer(i), details: setDetails, move: (f?) => setMoving([f.name]), copyUrl, download, remove: (f?) => remove([f.name]), pick };

  /* ---- keyboard ---- */
  const onKeyDown = (e?) => {
    if (e.target.closest?.("input, textarea, [role=menu]")) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && !single) {
      e.preventDefault();
      selectAll(true);
    } else if (e.key === "Escape" && selected.size) {
      setSelected(new Set<any>());
    } else if (e.key === "Enter" && selectedFiles.length) {
      e.preventDefault();
      picker ? pick(selectedFiles) : setViewer(files.indexOf(selectedFiles[0]));
    } else if ((e.key === "Delete" || e.key === "Backspace") && selectedFiles.length && canDelete && !picker) {
      e.preventDefault();
      remove(selectedFiles.map((f) => f.name));
    }
  };

  /* ---- drop to upload ---- */
  const hasFiles = (e?) => Array.from(e.dataTransfer?.types || []).includes("Files");
  const dropHandlers = canUpload ? {
    onDragEnter: (e?) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth.current++; setDropping(true); },
    onDragOver: (e?) => { if (hasFiles(e)) e.preventDefault(); },
    onDragLeave: (e?) => { if (!hasFiles(e)) return; dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDropping(false); },
    onDrop: (e?) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth.current = 0; setDropping(false); upload(e.dataTransfer.files); },
  } : {};

  const drives = data.drives || [];
  const empty = !folders.length && !files.length;
  const sharedProps = { files, folders, selected, select, selectAll, open, isPickable, picker, canDelete, writable: canUpload, searching, actions: fileActions, openFolder: (f?) => load({ folder: f.path }), renameFolder, deleteFolder };

  return (
    <div className="flex min-h-[60vh] w-full gap-4" onKeyDown={onKeyDown}>
      <input ref={inputRef} type="file" multiple className="hidden" accept={picker?.accept || undefined}
        onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />

      {/* Libraries */}
      <nav aria-label={__("Libraries")} className="hidden w-52 shrink-0 flex-col gap-0.5 md:flex">
        <DriveButton drive={drives[0] || { app: null }} active={!location.app} onClick={() => load({ app: null, folder: "" })} />
        {drives.length > 1 && <div className="px-2 pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">{__("Apps")}</div>}
        <div className="flex max-h-[65vh] flex-col gap-0.5 overflow-y-auto">
          {drives.slice(1).map((drive) => (
            <DriveButton key={drive.app} drive={drive} active={location.app === drive.app} onClick={() => load({ app: drive.app, folder: "" })} />
          ))}
        </div>
        <StorageMeter storage={data.storage} />
      </nav>

      <div className="relative flex min-w-0 flex-1 flex-col gap-3" tabIndex={-1} {...dropHandlers}>
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm md:hidden"
            value={location.app || ""}
            onChange={(e) => load({ app: e.target.value || null, folder: "" })}
            aria-label={__("Library")}
          >
            {drives.map((d) => <option key={d.app || ""} value={d.app || ""}>{driveLabel(d.app)}</option>)}
          </select>
          <Breadcrumb app={location.app} path={data.path || []} onGo={(folder) => load({ folder })} />
          <div className="ml-auto flex items-center gap-2">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={location.folder ? __("Search in this folder") : __("Search")}
                className="h-9 w-44 pl-8 pr-7 lg:w-56"
                aria-label={__("Search files")}
              />
              {searchText && (
                <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setSearchText("")} aria-label={__("Clear search")}>
                  <XIcon className="h-4 w-4" />
                </button>
              )}
            </div>
            {inlineActions && canUpload && (
              <>
                <Button variant="outline" size="sm" className="gap-1.5 h-9" onClick={newFolder} title={__("New folder")}><FolderPlusIcon className="h-4 w-4" /><span className="max-lg:hidden">{__("New folder")}</span></Button>
                <Button variant="outline" size="sm" className="gap-1.5 h-9" onClick={() => inputRef.current?.click()} title={__("Upload")}><UploadIcon className="h-4 w-4" /><span className="max-lg:hidden">{__("Upload")}</span></Button>
              </>
            )}
            <SortMenu sort={location.sort} order={location.order} onChange={(change) => load(change)} />
            <div className="flex rounded-md border p-0.5" role="group" aria-label={__("View")}>
              <Button variant={view === "grid" ? "secondary" : "ghost"} size="icon" className="gap-1.5 h-7 w-7" onClick={() => setView("grid")} aria-label={__("Grid")} title={__("Grid")}><LayoutGridIcon className="h-4 w-4" /></Button>
              <Button variant={view === "list" ? "secondary" : "ghost"} size="icon" className="gap-1.5 h-7 w-7" onClick={() => setView("list")} aria-label={__("List")} title={__("List")}><ListIcon className="h-4 w-4" /></Button>
            </div>
          </div>
        </div>

        {!writable && (
          <div className="flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
            <LockIcon className="h-3.5 w-3.5" />{__("App files are read-only here: they change in development and are deployed with the app.")}
          </div>
        )}

        {/* Status / selection bar: always there, so selecting never moves the items (double-click keeps its target). */}
        <div className={cn("flex h-10 items-center gap-2 rounded-md border px-3 text-sm", selected.size ? "bg-muted/40" : "border-transparent text-muted-foreground")}>
          {selected.size === 0 ? (
            <span>{itemsLabel((data.pagination?.totalRecords) ?? (folders.length + files.length))}</span>
          ) : (
          <>
            <span className="font-medium">{__("{0} selected", selected.size)}</span>
            <div className="ml-auto flex items-center gap-1">
              {picker ? (
                <Button size="sm" className="gap-1.5 h-7" onClick={() => pick(selectedFiles)}><CheckIcon className="h-4 w-4" />{__("Select")}</Button>
              ) : (
                <>
                  {selectedFiles.length === 1 && <Button variant="ghost" size="sm" className="gap-1.5 h-7" onClick={() => setViewer(files.indexOf(selectedFiles[0]))}><EyeIcon className="h-4 w-4" />{__("Open")}</Button>}
                  {canUpload && <Button variant="ghost" size="sm" className="gap-1.5 h-7" onClick={() => setMoving(selectedFiles.map((f) => f.name))}><FolderInputIcon className="h-4 w-4" />{__("Move")}</Button>}
                  {canDelete && <Button variant="ghost" size="sm" className="gap-1.5 h-7 text-destructive hover:text-destructive" onClick={() => remove(selectedFiles.map((f) => f.name))}><Trash2Icon className="h-4 w-4" />{__("Delete")}</Button>}
                </>
              )}
              <Button variant="ghost" size="icon" className="gap-1.5 h-7 w-7" onClick={() => setSelected(new Set<any>())} aria-label={__("Clear selection")}><XIcon className="h-4 w-4" /></Button>
            </div>
          </>
          )}
        </div>

        {/* Content */}
        <div className={cn("min-h-40 flex-1 transition-opacity", loading && "pointer-events-none opacity-50")}
          onClick={(e) => { if (e.target === e.currentTarget) setSelected(new Set<any>()); }}>
          {empty ? (
            <EmptyState searching={searching} writable={canUpload} />
          ) : view === "list" ? (
            <ListView {...sharedProps} />
          ) : (
            <GridView {...sharedProps} />
          )}
        </div>

        <Pager pagination={data.pagination} onPage={(page) => load({ page })} />

        {loading && <Loader2Icon className="absolute right-3 top-14 h-5 w-5 animate-spin text-muted-foreground" />}

        {dropping && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary bg-background/80 text-sm font-medium">
            <UploadCloudIcon className="h-10 w-10 text-primary" />
            {__("Drop to upload to {0}", data.path?.length ? data.path[data.path.length - 1] : driveLabel(location.app))}
          </div>
        )}
      </div>

      {viewer !== null && files[viewer] && (
        <FileViewer
          files={files}
          index={viewer}
          onIndex={setViewer}
          onClose={() => setViewer(null)}
          onDetails={(file) => setDetails(file)}
          onDownload={download}
          onCopyUrl={copyUrl}
          onDelete={canDelete && !picker ? (file) => remove([file.name]) : null}
          onPick={picker ? (file) => { setViewer(null); pick([file]); } : null}
        />
      )}
      {details && (
        <FileDetails
          file={details}
          library={driveLabel(location.app)}
          onClose={() => setDetails(null)}
          onCopyUrl={copyUrl}
          onDownload={download}
          onMove={canUpload && !picker ? () => setMoving([details.name]) : null}
          onDelete={canDelete && !picker ? () => remove([details.name]) : null}
        />
      )}
      <UploadPanel queue={queue} />
      {conflict && (
        <ConflictDialog
          names={conflict.existing}
          total={conflict.files.length}
          onChoose={resolveConflict}
          onClose={() => setConflict(null)}
        />
      )}
      {moving && (
        <MoveDialog
          names={moving}
          tree={data.tree || []}
          current={moving.length === 1 ? (files.find((f) => f.name === moving[0])?.folder ?? location.folder) : null}
          library={driveLabel(location.app)}
          onClose={() => setMoving(null)}
          onMove={(folder) => move(moving, folder)}
        />
      )}
    </div>
  );
}

/** The space of the workspace's plan and how much is taken; nothing when it has no limit. */
function StorageMeter({ storage }: Record<string, any>) {
  if (!storage?.limit) return null;
  const percent = Math.min(100, Math.round((storage.used * 100) / storage.limit));
  const color = percent >= 100 ? "bg-destructive" : percent >= 80 ? "bg-orange-500" : "bg-primary";
  return (
    <div className="mt-3 border-t px-2 pt-3 text-xs text-muted-foreground">
      <div className="mb-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="meter" aria-label={__("Storage")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className={cn("h-full rounded-full", color)} style={{ width: `${percent}%` }} />
      </div>
      {__("{0} of {1} used", [fileSize(storage.used), fileSize(storage.limit)])}
      {percent >= 100 && <p className="mt-1 text-destructive">{__("Full: delete files or upgrade the plan to add more.")}</p>}
    </div>
  );
}

function DriveButton({ drive, active, onClick }: Record<string, any>) {
  const Icon = drive.app ? PackageIcon : HardDriveIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted",
        active ? "bg-muted font-medium text-foreground" : "text-muted-foreground",
      )}
      aria-current={active ? "page" : undefined}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{driveLabel(drive.app)}</span>
      {drive.writable === false && <LockIcon className="ml-auto h-3 w-3 shrink-0 opacity-60" aria-label={__("Read-only")} />}
    </button>
  );
}

function Breadcrumb({ app, path, onGo }: Record<string, any>) {
  const Icon = app ? PackageIcon : HardDriveIcon;
  return (
    <nav aria-label={__("Folder")} className="flex min-w-0 items-center gap-0.5 text-sm">
      <button type="button" onClick={() => onGo("")} className={cn("flex items-center gap-1.5 rounded px-1.5 py-1 hover:bg-muted", !path.length && "font-medium")}>
        <Icon className="h-4 w-4" />
        <span className="max-w-40 truncate">{driveLabel(app)}</span>
      </button>
      {path.map((segment, i) => (
        <span key={i} className="flex min-w-0 items-center gap-0.5">
          <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <button
            type="button"
            onClick={() => onGo(path.slice(0, i + 1).join("/"))}
            className={cn("max-w-40 truncate rounded px-1.5 py-1 hover:bg-muted", i === path.length - 1 && "font-medium")}
          >
            {segment}
          </button>
        </span>
      ))}
    </nav>
  );
}

function SortMenu({ sort, order, onChange }: Record<string, any>) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5 h-9" title={__("Sort")}>
          <ArrowUpDownIcon className="h-4 w-4" /><span className="max-xl:hidden">{__(SORT_LABELS[sort] || "Name")}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel>{__("Sort by")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sort} onValueChange={(value) => onChange({ sort: value })}>
          {Object.entries(SORT_LABELS).map(([key, label]) => <DropdownMenuRadioItem key={key} value={key}>{__(label)}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={order} onValueChange={(value) => onChange({ order: value })}>
          <DropdownMenuRadioItem value="asc">{__("Ascending")}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="desc">{__("Descending")}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FileMenu({ file, index, picker, canDelete, writable, actions, className }: Record<string, any>) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className={cn("gap-1.5 h-7 w-7", className)} aria-label={__("File actions")} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          <MoreHorizontalIcon className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48" onClick={(e) => e.stopPropagation()}>
        {picker && <DropdownMenuItem className="gap-2 [&_svg]:h-4 [&_svg]:w-4" onSelect={() => actions.pick([file])}><CheckIcon />{__("Select")}</DropdownMenuItem>}
        <DropdownMenuItem className="gap-2 [&_svg]:h-4 [&_svg]:w-4" onSelect={() => actions.view(index)}><EyeIcon />{__("Preview")}</DropdownMenuItem>
        <DropdownMenuItem className="gap-2 [&_svg]:h-4 [&_svg]:w-4" onSelect={() => actions.details(file)}><InfoIcon />{__("Details")}</DropdownMenuItem>
        {writable && !picker && <DropdownMenuItem className="gap-2 [&_svg]:h-4 [&_svg]:w-4" onSelect={() => actions.move(file)}><FolderInputIcon />{__("Move to…")}</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="gap-2 [&_svg]:h-4 [&_svg]:w-4" onSelect={() => actions.copyUrl(file)}><LinkIcon />{__("Copy link")}</DropdownMenuItem>
        <DropdownMenuItem className="gap-2 [&_svg]:h-4 [&_svg]:w-4" onSelect={() => actions.download(file)}><DownloadIcon />{__("Download")}</DropdownMenuItem>
        {canDelete && !picker && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="gap-2 text-destructive focus:text-destructive [&_svg]:h-4 [&_svg]:w-4" onSelect={() => actions.remove(file)}><Trash2Icon />{__("Delete")}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FolderMenu({ folder, writable, canDelete, openFolder, renameFolder, deleteFolder, className }: Record<string, any>) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className={cn("gap-1.5 h-7 w-7", className)} aria-label={__("Folder actions")} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontalIcon className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem className="gap-2 [&_svg]:h-4 [&_svg]:w-4" onSelect={() => openFolder(folder)}><FolderIcon />{__("Open")}</DropdownMenuItem>
        {writable && <DropdownMenuItem className="gap-2 [&_svg]:h-4 [&_svg]:w-4" onSelect={() => renameFolder(folder)}><PencilIcon />{__("Rename")}</DropdownMenuItem>}
        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="gap-2 text-destructive focus:text-destructive [&_svg]:h-4 [&_svg]:w-4" onSelect={() => deleteFolder(folder)}><Trash2Icon />{__("Delete")}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const itemsLabel = (n?) => (n === 1 ? __("1 item") : __("{0} items", n));
const hoverReveal = "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100";

function GridView({ files, folders, selected, select, open, isPickable, picker, canDelete, writable, searching, actions, openFolder, renameFolder, deleteFolder }: Record<string, any>) {
  const grid = { gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 8.5rem), 1fr))" };
  return (
    <div className="flex flex-col gap-5">
      {folders.length > 0 && (
        <div className="grid gap-3" style={grid}>
          {folders.map((folder) => (
            <div
              key={folder.path}
              role="button"
              tabIndex={0}
              onClick={() => openFolder(folder)}
              onKeyDown={(e) => { if (e.key === "Enter") openFolder(folder); }}
              className="group relative flex cursor-pointer items-center gap-2.5 rounded-lg border bg-card p-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title={folder.path}
            >
              <FolderIcon className="h-8 w-8 shrink-0 fill-amber-400/30 text-amber-500" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{folder.name}</div>
                <div className="truncate text-xs text-muted-foreground">{searching && folder.parent ? folder.parent : itemsLabel(folder.items)}</div>
              </div>
              {(writable || canDelete) && (
                <FolderMenu folder={folder} writable={writable} canDelete={canDelete} openFolder={openFolder} renameFolder={renameFolder} deleteFolder={deleteFolder}
                  className={cn("absolute right-1 top-1", hoverReveal)} />
              )}
            </div>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <div className="grid gap-3" style={grid}>
          {files.map((file, index) => {
            const isSelected = selected.has(file.name);
            const pickable = isPickable(file);
            return (
              <div
                key={file.name}
                role="option"
                aria-selected={isSelected}
                aria-disabled={!pickable}
                tabIndex={0}
                onClick={(e) => (e.detail === 2 ? pickable && open(file, index) : select(file, index, e))}
                onKeyDown={(e) => { if (e.key === " ") { e.preventDefault(); select(file, index, { toggle: true }); } }}
                className={cn(
                  "group relative flex cursor-pointer select-none flex-col overflow-hidden rounded-lg border bg-card transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-foreground/20",
                  !pickable && "cursor-not-allowed opacity-40",
                )}
                title={file.name}
              >
                {/* The image is laid out absolutely: its own size never stretches the card. */}
                <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-muted/40">
                  <FileThumb file={file} className="absolute inset-0 p-2" />
                </div>
                <div className="flex min-w-0 flex-col gap-0.5 border-t px-2 py-1.5">
                  <span className="truncate text-xs font-medium">{file.name}</span>
                  <span className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                    <span className="truncate">{searching && file.folder ? file.folder : fileSize(file.size)}</span>
                    <span className="uppercase">{file.extention}</span>
                  </span>
                </div>
                {pickable && (
                  <span className={cn("absolute left-1.5 top-1.5 rounded bg-card", isSelected ? "opacity-100" : hoverReveal)} onClick={(e) => e.stopPropagation()}>
                    <Checkbox className="h-4 w-4" checked={isSelected} onCheckedChange={() => select(file, index, { toggle: true })} aria-label={__("Select {0}", file.name)} />
                  </span>
                )}
                <FileMenu file={file} index={index} picker={picker} canDelete={canDelete} writable={writable} actions={actions}
                  className={cn("absolute right-1 top-1 bg-card/80 backdrop-blur", hoverReveal)} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ListView({ files, folders, selected, select, selectAll, open, isPickable, picker, canDelete, writable, searching, actions, openFolder, renameFolder, deleteFolder }: Record<string, any>) {
  const all = files.filter(isPickable);
  const allSelected = all.length > 0 && all.every((f) => selected.has(f.name));
  const multiple = !picker || picker.multiple;
  const toggleAll = () => selectAll(!allSelected);

  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="w-9 px-3 py-2 text-left">
              {multiple && <Checkbox className="h-4 w-4" checked={allSelected} onCheckedChange={toggleAll} aria-label={__("Select all")} />}
            </th>
            <th className="w-full px-2 py-2 text-left font-medium">{__("Name")}</th>
            {searching && <th className="px-2 py-2 text-left font-medium max-md:hidden">{__("Folder")}</th>}
            <th className="whitespace-nowrap px-2 py-2 text-right font-medium">{__("Size")}</th>
            <th className="w-20 px-2 py-2 text-left font-medium max-sm:hidden">{__("Type")}</th>
            <th className="whitespace-nowrap px-2 py-2 text-left font-medium max-lg:hidden">{__("Modified")}</th>
            <th className="w-10" />
          </tr>
        </thead>
        <tbody>
          {folders.map((folder) => (
            <tr key={folder.path} className="group cursor-pointer border-b last:border-0 hover:bg-muted/50" onClick={() => openFolder(folder)}>
              <td className="px-3 py-1.5" />
              <td className="px-2 py-1.5">
                <span className="flex items-center gap-2.5">
                  <FolderIcon className="h-5 w-5 shrink-0 fill-amber-400/30 text-amber-500" />
                  <span className="truncate font-medium">{folder.name}</span>
                </span>
              </td>
              {searching && <td className="px-2 py-1.5 text-muted-foreground max-md:hidden">{folder.parent || "/"}</td>}
              <td className="whitespace-nowrap px-2 py-1.5 text-right text-muted-foreground">{itemsLabel(folder.items)}</td>
              <td className="px-2 py-1.5 text-muted-foreground max-sm:hidden">{__("Folder")}</td>
              <td className="px-2 py-1.5 max-lg:hidden" />
              <td className="px-1 py-1 text-right">
                {(writable || canDelete) && <FolderMenu folder={folder} writable={writable} canDelete={canDelete} openFolder={openFolder} renameFolder={renameFolder} deleteFolder={deleteFolder} className={hoverReveal} />}
              </td>
            </tr>
          ))}
          {files.map((file, index) => {
            const isSelected = selected.has(file.name);
            const pickable = isPickable(file);
            return (
              <tr
                key={file.name}
                aria-selected={isSelected}
                onClick={(e) => (e.detail === 2 ? pickable && open(file, index) : select(file, index, e))}
                className={cn("group cursor-pointer select-none border-b last:border-0", isSelected ? "bg-primary/10" : "hover:bg-muted/50", !pickable && "cursor-not-allowed opacity-40")}
              >
                <td className="px-3 py-1.5" onClick={(e) => e.stopPropagation()}>
                  {pickable && <Checkbox className="h-4 w-4" checked={isSelected} onCheckedChange={() => select(file, index, { toggle: true })} aria-label={__("Select {0}", file.name)} />}
                </td>
                <td className="max-w-0 px-2 py-1.5">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded border bg-muted/40">
                      <FileThumb file={file} iconClassName="h-4 w-4" />
                    </span>
                    <span className="truncate" title={file.name}>{file.name}</span>
                  </span>
                </td>
                {searching && <td className="px-2 py-1.5 text-muted-foreground max-md:hidden">{file.folder || "/"}</td>}
                <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-muted-foreground">{fileSize(file.size)}</td>
                <td className="px-2 py-1.5 uppercase text-muted-foreground max-sm:hidden">{file.extention}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground max-lg:hidden">{file.created_at ? formatDateTime(file.created_at, "short") : "—"}</td>
                <td className="px-1 py-1 text-right">
                  <FileMenu file={file} index={index} picker={picker} canDelete={canDelete} writable={writable} actions={actions} className={hoverReveal} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function EmptyState({ searching, writable }: Record<string, any>) {
  return (
    <div className="flex h-full min-h-60 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
      {searching ? <SearchIcon className="h-8 w-8 opacity-50" /> : <FolderIcon className="h-10 w-10 opacity-40" />}
      <span className="font-medium text-foreground">{searching ? __("No files match your search") : __("This folder is empty")}</span>
      {!searching && writable && <span>{__("Drag files here or use Upload.")}</span>}
    </div>
  );
}

function Pager({ pagination, onPage }: Record<string, any>) {
  if (!pagination || pagination.totalPages <= 1) return null;
  const { page, pageSize, totalPages, totalRecords } = pagination;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalRecords);
  return (
    <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
      <span>{__("{0}–{1} of {2}", [from, to, totalRecords])}</span>
      <Button variant="outline" size="icon" className="gap-1.5 h-8 w-8" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={__("Previous page")}><ChevronLeftIcon className="h-4 w-4" /></Button>
      <Button variant="outline" size="icon" className="gap-1.5 h-8 w-8" disabled={page >= totalPages} onClick={() => onPage(page + 1)} aria-label={__("Next page")}><ChevronRightIcon className="h-4 w-4" /></Button>
    </div>
  );
}
