import { createSignal, For, Match, Show, Switch } from "solid-js";
import { Dynamic } from "@solidjs/web";
import loopar from "loopar";
import { Button } from "@cn/components/ui/button";
import { CheckCircle2Icon, AlertCircleIcon, RotateCwIcon, XIcon, ChevronDownIcon, ChevronUpIcon, Loader2Icon } from "@@tools/icons";
import { fileSize, iconOf } from "./explorer-shared";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/** Requests in flight at once. */
const CONCURRENCY = 3;
/** Same limit as the server (body parser `fileSize`, core/server/http/body.ts): refused here before sending. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
/** Same list as the server's upload guard (active content). */
const BLOCKED = new Set(["html", "htm", "xhtml", "xht", "shtml", "shtm", "htc", "mhtml", "mht", "svg", "svgz", "xml", "xsl", "xslt", "js", "mjs", "cjs", "jse", "swf"]);

let sequence = 0;
const extOf = (name = "") => (name.includes(".") ? name.split(".").pop().toLowerCase() : "");

/** Why a file can't be sent at all, or null. */
function refusal(file?) {
  if (BLOCKED.has(extOf(file.name))) return __("This type of file is not allowed for security reasons.");
  if (file.size > MAX_UPLOAD_BYTES) return __("Larger than {0}.", fileSize(MAX_UPLOAD_BYTES));
  return null;
}

type UploadItem = {
  id: number;
  file: File;
  name: string;
  size: number;
  target: any;
  progress: number;
  status: "queued" | "uploading" | "done" | "error" | "canceled";
  error: string | null;
  retryable: boolean;
};

export type UploadQueue = {
  readonly items: UploadItem[];
  add: (files: FileList | File[], target?: any) => void;
  cancel: (id: number) => void;
  cancelAll: () => void;
  retry: (id: number) => void;
  clear: () => void;
};

/**
 * Upload queue: one request per file, CONCURRENCY at a time, each with its
 * progress, cancel and retry. `onSettled(names)` runs when a batch is over,
 * with the stored names of the files that went up.
 */
export function useUploadQueue(options: { onSettled?: (names: string[]) => void } = {}): UploadQueue {
  const [items, setItems] = createSignal<UploadItem[]>([], { ownedWrite: true });
  // Plain mirror: the queue is fed from callbacks between flushes.
  let list: UploadItem[] = [];
  const controllers: Record<number, AbortController> = {};
  let uploaded: string[] = [];
  let active = false;

  const commit = (next: UploadItem[]) => {
    list = next;
    setItems(next);
    feed();
  };
  const patch = (id: number, change: Partial<UploadItem>) => commit(list.map((item) => (item.id === id ? { ...item, ...change } : item)));

  const start = (item: UploadItem) => {
    const controller = new AbortController();
    controllers[item.id] = controller;
    const { app, folder, conflict }: Record<string, any> = item.target || {};
    const body = new FormData();
    body.append("files[]", item.file);

    loopar.call("File Manager", "upload", {
      query: { app: app || "", folder: folder || "", conflict: conflict || "keep" },
      body,
      freeze: false,
      notifyError: false,
      followRedirect: false,
      signal: controller.signal,
      onUploadProgress: (fraction?) => patch(item.id, { progress: fraction }),
      success: (r?) => {
        uploaded.push(...(r?.names || [item.name]));
        patch(item.id, { status: "done", progress: 1 });
      },
      error: (e?) => patch(item.id, { status: "error", error: e?.message || __("Upload failed"), retryable: true }),
      always: () => {
        delete controllers[item.id];
        // Cancelled: `always` runs without success/error.
        if (list.some((i) => i.id === item.id && i.status === "uploading")) patch(item.id, { status: "canceled" });
      },
    });
  };

  // Feed the queue; when nothing is left running, the batch is settled.
  function feed() {
    const running = list.filter((i) => i.status === "uploading").length;
    const queued = list.filter((i) => i.status === "queued");
    const next = queued.slice(0, Math.max(0, CONCURRENCY - running));
    if (next.length) {
      list = list.map((i) => (next.includes(i) ? { ...i, status: "uploading", progress: 0, error: null } : i));
      setItems(list);
      next.forEach(start);
    }

    const busy = running > 0 || queued.length > 0;
    if (busy) active = true;
    else if (active) {
      active = false;
      const names = uploaded;
      uploaded = [];
      if (names.length) options.onSettled?.(names);
    }
  }

  return {
    get items() { return items(); },
    /** Adds files going to `target` ({ app, folder, conflict }). */
    add(files, target) {
      const next = Array.from<File>(files || []).map((file): UploadItem => {
        const error = refusal(file);
        return { id: ++sequence, file, name: file.name, size: file.size, target, progress: 0, status: error ? "error" : "queued", error, retryable: !error };
      });
      if (next.length) commit([...list, ...next]);
    },
    cancel(id) {
      const item = list.find((i) => i.id === id);
      if (item?.status === "uploading") controllers[id]?.abort();
      else if (item?.status === "queued") patch(id, { status: "canceled" });
    },
    cancelAll() {
      Object.values(controllers).forEach((c) => c.abort());
      commit(list.map((i) => (i.status === "queued" ? { ...i, status: "canceled" } : i)));
    },
    retry: (id) => patch(id, { status: "queued", progress: 0, error: null }),
    /** Drops finished rows; closes the panel when nothing is left. */
    clear: () => commit(list.filter((i) => ["queued", "uploading"].includes(i.status))),
  };
}

/** Progress panel, bottom right (like Drive's): one row per file. */
export function UploadPanel(props: { queue: UploadQueue }) {
  const [collapsed, setCollapsed] = createSignal(false, { ownedWrite: true });
  const items = () => props.queue.items;
  const busy = () => items().filter((i) => ["queued", "uploading"].includes(i.status)).length;
  const done = () => items().filter((i) => i.status === "done").length;
  const failed = () => items().filter((i) => i.status === "error").length;
  const title = () => (busy()
    ? __("Uploading {0} of {1}", [done() + 1, items().filter((i) => i.status !== "canceled" && !(i.status === "error" && !i.retryable)).length])
    : failed() ? __("{0} uploaded, {1} failed", [done(), failed()]) : __("{0} uploads complete", done()));

  return (
    <Show when={items().length}>
      <div class="fixed bottom-4 right-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border bg-card shadow-xl" role="status" aria-live="polite">
        <div class="flex items-center gap-2 border-b bg-muted/40 px-3 py-2 text-sm font-medium">
          <Switch fallback={<CheckCircle2Icon class="h-4 w-4 text-emerald-500" />}>
            <Match when={busy()}><Loader2Icon class="h-4 w-4 animate-spin text-primary" /></Match>
            <Match when={failed()}><AlertCircleIcon class="h-4 w-4 text-destructive" /></Match>
          </Switch>
          <span class="truncate">{title()}</span>
          <div class="ml-auto flex items-center">
            <Button variant="ghost" size="icon" class="h-7 w-7" onClick={() => setCollapsed(!collapsed())} aria-label={collapsed() ? __("Expand") : __("Collapse")}>
              <Show when={collapsed()} fallback={<ChevronDownIcon class="h-4 w-4" />}><ChevronUpIcon class="h-4 w-4" /></Show>
            </Button>
            <Button variant="ghost" size="icon" class="h-7 w-7"
              onClick={busy() ? () => loopar.confirm(__("Cancel the uploads in progress?"), props.queue.cancelAll) : props.queue.clear}
              aria-label={busy() ? __("Cancel all") : __("Close")} title={busy() ? __("Cancel all") : __("Close")}>
              <XIcon class="h-4 w-4" />
            </Button>
          </div>
        </div>
        <Show when={!collapsed()}>
          <ul class="max-h-72 overflow-y-auto py-1">
            <For each={items()}>{(item) => (
              <li class="flex items-center gap-2.5 px-3 py-1.5 text-sm">
                <Dynamic component={iconOf({ name: item.name, type: item.file?.type }).icon} class="h-4 w-4 shrink-0 text-muted-foreground" />
                <div class="min-w-0 flex-1">
                  <div class={cn("truncate", item.status === "canceled" && "text-muted-foreground line-through")} title={item.name}>{item.name}</div>
                  <Show
                    when={item.status === "uploading" || item.status === "queued"}
                    fallback={
                      <div class={cn("truncate text-xs", item.status === "error" ? "text-destructive" : "text-muted-foreground")} title={item.error || undefined}>
                        {item.status === "error" ? item.error : item.status === "canceled" ? __("Canceled") : fileSize(item.size)}
                      </div>
                    }
                  >
                    <div class="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                      <div class="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                    </div>
                  </Show>
                </div>
                <Show when={item.status === "done"}><CheckCircle2Icon class="h-4 w-4 shrink-0 text-emerald-500" /></Show>
                <Show when={item.status === "error" && item.retryable}>
                  <Button variant="ghost" size="icon" class="h-7 w-7" onClick={() => props.queue.retry(item.id)} aria-label={__("Retry")} title={__("Retry")}><RotateCwIcon class="h-4 w-4" /></Button>
                </Show>
                <Show when={["queued", "uploading"].includes(item.status)}>
                  <Button variant="ghost" size="icon" class="h-7 w-7" onClick={() => props.queue.cancel(item.id)} aria-label={__("Cancel")} title={__("Cancel")}><XIcon class="h-4 w-4" /></Button>
                </Show>
              </li>
            )}</For>
          </ul>
        </Show>
      </div>
    </Show>
  );
}
