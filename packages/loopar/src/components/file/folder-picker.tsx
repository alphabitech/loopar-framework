import { createEffect, createSignal, For, Show, useContext } from "solid-js";
import { Dynamic } from "@solidjs/web";
import loopar from "loopar";
import { Modal } from "@dialog";
import { Button } from "@cn/components/ui/button";
import { FolderIcon, FolderOpenIcon, FolderPlusIcon, HardDriveIcon, PackageIcon, CheckIcon, Loader2Icon } from "@@tools/icons";
import { BaseFormContext } from "@form-context";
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
export function FolderPickerDialog(props: { library: Record<string, any>; current?: string; onPick: (path: string) => void; onClose: () => void }) {
  const [state, setState] = createSignal<{ drive: string | null; tree: string[]; writable: boolean } | null>(null, { ownedWrite: true });
  const [target, setTarget] = createSignal(props.current || "", { ownedWrite: true });

  const load = (select?: string) => request("browse", {
    body: { ...props.library, pageSize: 1 },
    freeze: false,
    success: (r?) => {
      const e: Record<string, any> = r?.explorer || {};
      setState({ drive: e.drive || null, tree: e.tree || [], writable: e.writable !== false });
      if (select !== undefined) setTarget(select);
    },
  });

  createEffect(() => [props.library.app, props.library.module], () => { load(); });

  const newFolder = () => loopar.prompt({
    title: __("New folder"),
    label: target() ? __("Name (inside {0})", target()) : __("Name"),
    placeholder: __("Untitled folder"),
    ok: (name?) => name && request("newFolder", {
      body: { app: state().drive, folder: target(), name },
      success: () => load([target(), name.trim()].filter(Boolean).join("/")),
    }),
  });

  const options = () => [{ path: "", name: driveLabel(state().drive), depth: 0, root: true }, ...state().tree.map((path) => ({
    path, name: path.slice(path.lastIndexOf("/") + 1), depth: path.split("/").length, root: false,
  }))];
  const canCreate = () => state()?.writable && award("File Manager", "upload");

  return (
    <Modal open={true} size="sm" title={__("Choose a folder")} hasFooter={false} onClose={props.onClose}>
      <Show when={state()} fallback={<div class="flex justify-center py-10"><Loader2Icon class="h-6 w-6 animate-spin text-muted-foreground" /></div>}>
        <div class="flex max-h-[50vh] flex-col gap-0.5 overflow-y-auto rounded-md border p-1" role="listbox" aria-label={__("Folders")}>
          <For each={options()}>{(option) => {
            const active = () => option.path === target();
            const icon = () => (option.root ? (state().drive ? PackageIcon : HardDriveIcon) : active() ? FolderOpenIcon : FolderIcon);
            return (
              <button
                type="button"
                role="option"
                aria-selected={active() ? "true" : "false"}
                onClick={() => setTarget(option.path)}
                onDblClick={() => props.onPick(option.path)}
                class={cn("flex items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted", active() && "bg-primary/10 font-medium text-foreground")}
                style={{ "padding-left": `${0.5 + option.depth * 1.1}rem` }}
              >
                <Dynamic component={icon()} class={cn("h-4 w-4 shrink-0", !option.root && "fill-amber-400/30 text-amber-500")} />
                <span class="truncate">{option.name}</span>
              </button>
            );
          }}</For>
        </div>
        <Show when={state().tree.length === 0}><p class="mt-2 text-xs text-muted-foreground">{__("This library has no folders yet.")}</p></Show>
        <div class="mt-4 flex flex-wrap items-center gap-2">
          <Show when={canCreate()}>
            <Button variant="ghost" class="gap-1.5" onClick={newFolder}><FolderPlusIcon class="h-4 w-4" />{__("New folder")}</Button>
          </Show>
          <div class="ml-auto flex gap-2">
            <Button variant="outline" onClick={props.onClose}>{__("Cancel")}</Button>
            <Button class="gap-1.5" onClick={() => props.onPick(target())}><CheckIcon class="h-4 w-4" />{__("Use this folder")}</Button>
          </div>
        </div>
      </Show>
    </Modal>
  );
}

/**
 * Element Editor helper (put it in an element's metaFields, next to its
 * folder field): shows the folder chosen in `field` and opens the picker on
 * the library `libraryField` names — "workspace", or the page's app.
 */
export function FolderPickerField(props: { field?: string; libraryField?: string; when?: ((values: Record<string, any>) => boolean) | null }) {
  const form = useContext(BaseFormContext);
  const editor = useElementEditor();
  const document = useDocument();
  const [open, setOpen] = createSignal(false, { ownedWrite: true });
  const field = props.field ?? "folder";
  const libraryField = props.libraryField ?? "library";

  const values = (): Record<string, any> => form?.values || {};
  const folder = () => values()[field] || "";
  const library = () => (values()[libraryField] === "workspace"
    ? { app: null }
    : { module: document?.Document?.data?.module || document?.Document?.module || null });

  return (
    <Show when={form && editor && (!props.when || props.when(values()))}>
      <div class="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
        <FolderIcon class="h-4 w-4 shrink-0 fill-amber-400/30 text-amber-500" />
        <span class={cn("min-w-0 flex-1 truncate", !folder() && "text-muted-foreground")}>{folder() || __("Library root")}</span>
        <Button type="button" variant="outline" size="sm" class="h-7" onClick={() => setOpen(true)}>{__("Choose…")}</Button>
        <Show when={open()}>
          <FolderPickerDialog
            library={library()}
            current={folder()}
            onClose={() => setOpen(false)}
            onPick={(path) => {
              form.setValue(editor.elementKey + field, path, { shouldDirty: true });
              setOpen(false);
            }}
          />
        </Show>
      </div>
    </Show>
  );
}
