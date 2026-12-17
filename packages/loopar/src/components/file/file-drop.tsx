import { createEffect, createSignal, For, Match, Show, Switch, untrack } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { FileBrowser } from "./file-browser";
import FilePreview from "./file-preview";
import FileContainer from "./file-container";
import fileManager from "./file-manager";
import { MonitorUpIcon, DatabaseIcon, Globe2Icon, UploadCloudIcon, Trash2Icon, Loader2Icon } from "@@tools/icons";
import loopar from "loopar";
import { validateFile } from "@@file/defaults";
import { isEqual } from 'es-toolkit/predicate';
import { useDesigner } from "@context/designer-context";
import { __ } from "@global/i18n";
import { award } from "@context/permissions";

const origins = [
  { name: "Local", icon: MonitorUpIcon, color: "bg-secondary" },
  { name: "Server", icon: DatabaseIcon, color: "bg-warning" },
  { name: "Web", icon: Globe2Icon, color: "bg-primary" },
  { name: "Trash", icon: Trash2Icon, color: "bg-danger" }
];

const decodeBase64Url = (s?) => {
  try {
    let b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    return atob(b64);
  } catch {
    return null;
  }
};

const resolveImageUrl = (rawUrl?) => {
  let u;
  try { u = new URL(rawUrl); } catch { return rawUrl; }

  if (u.hostname === 'imgs.search.brave.com') {
    const seg = u.pathname.split('/').filter(Boolean).pop() || '';
    const decoded = decodeBase64Url(seg);
    if (decoded && /^https?:\/\/.+/i.test(decoded)) return decoded;
  }

  if (/(^|\.)google\./i.test(u.hostname)) {
    const imgurl = u.searchParams.get('imgurl');
    if (imgurl && /^https?:\/\/.+/i.test(imgurl)) return imgurl;
  }

  if (/(^|\.)bing\.com$/i.test(u.hostname)) {
    const mediaurl = u.searchParams.get('mediaurl');
    if (mediaurl && /^https?:\/\/.+/i.test(mediaurl)) return mediaurl;
  }

  return rawUrl;
};

const deriveAssetName = (url?) => {
  try {
    const u = new URL(url);
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    if (last && /\.[a-z0-9]{2,5}$/i.test(last) && last.length <= 100) return last;
  } catch {}
  return `web-image-${Date.now().toString(36)}`;
};

/**
 * Drop zone and picker of a file input: local files, the server library,
 * a web URL. Holds the files as previews; `onChange` gets them (only for the
 * person's own changes — loading the current files is not an edit).
 */
export const FileDrop = (props: { data: Record<string, any>; files?: any; origins?: string[]; onChange?: (e: any) => void; inModal?: boolean }) => {
  const designer = useDesigner();
  const data = () => props.data || {};
  const accept = () => data().accept || "/*";

  const [dropping, setDropping] = createSignal(false, { ownedWrite: true });
  const [browsing, setBrowsing] = createSignal(false, { ownedWrite: true });
  const [previews, setPreviews] = createSignal<any[]>([], { ownedWrite: true });
  const [loaded, setLoaded] = createSignal(false, { ownedWrite: true });
  const [files, setFiles] = createSignal<any[]>(fileManager.getMappedFiles(untrack(() => props.files)), { ownedWrite: true });
  // Plain mirrors: a burst of picks (a FileList) merges file by file.
  let currentFiles = untrack(files);
  let currentPreviews: any[] = [];
  let touched = false;
  let input!: HTMLInputElement;

  const updateFiles = (next: any[]) => { currentFiles = next; setFiles(next); };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setFile(e.dataTransfer.files);
  };

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDropping(true);
  };

  const handleDragLeave = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDropping(false);
  };

  const objectUrl = (f: File) => (/^(video|audio|image)\//.test(f?.type || "") ? URL.createObjectURL(f) : null);

  const makePreviews = (list: any[]) => {
    const promises = list.map((file) => new Promise((resolve, reject) => {
      if (!(file instanceof File)) return resolve(fileManager.getMappedFiles([file])[0] || file);
      if ((file.type || "").match("image.*")) {
        const reader = new FileReader();
        reader.onload = (e) => resolve({ name: file.name, src: e.target.result, previewSrc: e.target.result, type: "image", rawFile: file });
        reader.onerror = reject;
        reader.readAsDataURL(file);
      } else {
        resolve({ name: file.name, src: objectUrl(file), previewSrc: objectUrl(file), type: "file", rawFile: file });
      }
    }));

    Promise.all(promises).then((next) => {
      if (!isEqual(currentPreviews, next)) {
        currentPreviews = next;
        setPreviews(next);
      }
      setLoaded(true);
      setDropping(false);
      if (touched) props.onChange?.({ target: { value: next } });
    }).catch(() => {
      setLoaded(true);
      setDropping(false);
      loopar.alert("An error occurred while reading the files. Please try again.", { type: "error" });
    });
  };

  // Client only: previews of local files need the browser.
  createEffect(files, (list) => { untrack(() => makePreviews(list)); });

  const mergeFiles = (list: any[] = [], newFiles: any[]) => {
    if (data().multiple) {
      return [...list, ...newFiles].filter((file, index, self) => (
        index === self.findIndex((f) => f.name === file.name && f.size === file.size)
      ));
    }
    return Array.isArray(newFiles) ? [newFiles[0]] : Array.isArray(list) ? [list[0]] : [];
  };

  const setFile = (file?) => {
    if (!file) return;
    touched = true;
    if (Array.isArray(file)) return file.forEach((f) => setFile(f));
    if (file instanceof FileList) return Array.from(file).forEach((f) => setFile(f));

    let normalized = file;
    if (!(file instanceof File) && typeof file === "object") {
      normalized = fileManager.getMappedFiles([file])[0] || file;
    }

    validateFile(normalized, accept());
    updateFiles(mergeFiles([...currentFiles], [normalized]));
  };

  const handleClearFiles = () => {
    loopar.confirm("Are you sure you want to delete all files?", () => {
      touched = true;
      updateFiles([]);
    });
  };

  const hasFiles = () => previews().length > 0;

  const handleAction = (e: MouseEvent, origin: { name: string }) => {
    e.preventDefault();
    e.stopPropagation();
    if (designer.designerMode) return;

    if (origin.name === "Local") return input.click();
    if (origin.name === "Server") return setBrowsing(true);
    if (origin.name === "Web") {
      loopar.prompt({
        title: "Web file",
        label: "Enter the URL of the file",
        placeholder: "https://",
        validate: (url?) => {
          if (!url) loopar.throw("URL is required");
          if (!url.match(/^https?:\/\/.+/)) loopar.throw("Invalid URL");
          return true;
        },
        ok: (rawUrl?) => {
          const url = resolveImageUrl(rawUrl);
          const probe = new Image();
          probe.onload = () => {
            setFile({ name: deriveAssetName(url), src: url, type: "image", importPending: true, importMode: "reference" });
          };
          probe.onerror = () => loopar.alert("The URL did not resolve to a valid image.", { type: "error" });
          probe.src = url;
        },
      });
    }
    if (origin.name === "Trash") handleClearFiles();
  };

  // The server's file library lists every file of the workspace: only for
  // whoever may list it (File Manager). Uploading from the computer or the web
  // stays open to anyone editing the field.
  const visibleOrigins = () => origins.filter((origin) => {
    if (!hasFiles() && origin.name === "Trash") return false;
    if (origin.name === "Server" && !award("File Manager", "list")) return false;
    const allowed = props.origins;
    return !(allowed && allowed.length > 0 && !allowed.includes(origin.name));
  });

  return (
    <div
      class={`flex h-full items-center justify-center bg-background/50 ${!hasFiles() ? "flex-col" : "flex-row"} ${dropping() ? "drag-over" : ""}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        type="file"
        class="hidden"
        onChange={(e) => setFile(e.currentTarget.files)}
        multiple={!!data().multiple}
        accept={accept()}
        ref={input}
      />
      <Switch fallback={<Loader2Icon class="h-10 w-10 animate-spin text-slate-500" />}>
        <Match when={dropping()}>
          <div class="flex w-full flex-col items-center text-lg">
            <UploadCloudIcon class="h-12 w-12" />
            {__("Drop files here!")}
          </div>
        </Match>
        <Match when={loaded()}>
          <Show when={!hasFiles()}>
            <div class="mb-2">
              <small class="flex w-full text-center text-lg">{__("Drag & Drop or upload from")}</small>
            </div>
          </Show>
          <div class={`flex gap-2 ${!hasFiles() ? "flex-row" : "flex-col"}`}>
            <For each={visibleOrigins()}>{(origin) => (
              <button
                type="button"
                class={`flex ${!hasFiles() ? "w-16" : "w-12"} cursor-pointer flex-col items-center rounded border bg-card p-2 shadow transition-colors hover:bg-muted/50`}
                onClick={(e) => handleAction(e, origin)}
              >
                <Dynamic component={origin.icon} />
                <Show when={!hasFiles()}>{origin.name}</Show>
              </button>
            )}</For>
          </div>
        </Match>
      </Switch>
      <Show when={hasFiles()}>
        <FileContainer>
          <For each={previews()}>{(file) => (
            <FilePreview
              file={file}
              onDelete={designer.designerMode ? null : () => {
                touched = true;
                updateFiles(currentFiles.filter((f) => f.name !== file.name));
              }}
            />
          )}</For>
        </FileContainer>
      </Show>
      <Show when={browsing()}>
        <FileBrowser
          hasTitle={false}
          onClose={() => setBrowsing(false)}
          onSelect={(picked) => {
            setFile(picked);
            setBrowsing(false);
          }}
          multiple={!!data().multiple}
          accept={accept()}
          height={512}
          inModal={props.inModal}
        />
      </Show>
    </div>
  );
};
