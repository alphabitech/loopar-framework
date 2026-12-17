import { useCallback, useEffect, useRef, useState } from "react";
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

/**
 * Upload queue: one request per file, CONCURRENCY at a time, each with its
 * progress, cancel and retry. `onSettled(names)` runs when a batch is over,
 * with the stored names of the files that went up.
 */
export function useUploadQueue({ onSettled }: Record<string, any> = {}) {
  const [items, setItems] = useState([]);
  const controllers = useRef<Record<string, any>>({});
  const uploaded = useRef([]);
  const settled = useRef(onSettled);
  settled.current = onSettled;

  const patch = useCallback((id?, change?) => {
    setItems((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }, []);

  /** Adds files going to `target` ({ app, folder, conflict }). */
  const add = useCallback((files?, target?) => {
    const next = Array.from<any>(files || []).map((file) => {
      const error = refusal(file);
      return { id: ++sequence, file, name: file.name, size: file.size, target, progress: 0, status: error ? "error" : "queued", error, retryable: !error };
    });
    if (next.length) setItems((list) => [...list, ...next]);
  }, []);

  const start = useCallback((item?) => {
    const controller = new AbortController();
    controllers.current[item.id] = controller;
    patch(item.id, { status: "uploading", progress: 0, error: null });

    const body = new FormData();
    body.append("files[]", item.file);
    const { app, folder, conflict }: Record<string, any> = item.target || {};

    loopar.call("File Manager", "upload", {
      query: { app: app || "", folder: folder || "", conflict: conflict || "keep" },
      body,
      freeze: false,
      notifyError: false,
      followRedirect: false,
      signal: controller.signal,
      onUploadProgress: (fraction?) => patch(item.id, { progress: fraction }),
      success: (r?) => {
        uploaded.current.push(...(r?.names || [item.name]));
        patch(item.id, { status: "done", progress: 1 });
      },
      error: (e?) => patch(item.id, { status: "error", error: e?.message || __("Upload failed"), retryable: true }),
      always: () => {
        delete controllers.current[item.id];
        // Cancelled: `always` runs without success/error.
        setItems((list) => list.map((i) => (i.id === item.id && i.status === "uploading" ? { ...i, status: "canceled" } : i)));
      },
    });
  }, [patch]);

  // Feed the queue; when nothing is left running, the batch is settled.
  const active = useRef(false);
  useEffect(() => {
    const running = items.filter((i) => i.status === "uploading").length;
    const queued = items.filter((i) => i.status === "queued");
    queued.slice(0, Math.max(0, CONCURRENCY - running)).forEach(start);

    const busy = running > 0 || queued.length > 0;
    if (busy) active.current = true;
    else if (active.current) {
      active.current = false;
      const names = uploaded.current;
      uploaded.current = [];
      if (names.length) settled.current?.(names);
    }
  }, [items, start]);

  const cancel = useCallback((id?) => {
    const item = items.find((i) => i.id === id);
    if (item?.status === "uploading") controllers.current[id]?.abort();
    else if (item?.status === "queued") patch(id, { status: "canceled" });
  }, [items, patch]);

  const cancelAll = useCallback(() => {
    Object.values(controllers.current).forEach((c) => c.abort());
    setItems((list) => list.map((i) => (i.status === "queued" ? { ...i, status: "canceled" } : i)));
  }, []);

  const retry = useCallback((id?) => patch(id, { status: "queued", progress: 0, error: null }), [patch]);

  /** Drops finished rows; closes the panel when nothing is left. */
  const clear = useCallback(() => setItems((list) => list.filter((i) => ["queued", "uploading"].includes(i.status))), []);

  return { items, add, cancel, cancelAll, retry, clear };
}

/** Progress panel, bottom right (like Drive's): one row per file. */
export function UploadPanel({ queue }: Record<string, any>) {
  const [collapsed, setCollapsed] = useState(false);
  const { items, cancel, cancelAll, retry, clear } = queue;
  if (!items.length) return null;

  const busy = items.filter((i) => ["queued", "uploading"].includes(i.status)).length;
  const done = items.filter((i) => i.status === "done").length;
  const failed = items.filter((i) => i.status === "error").length;
  const title = busy
    ? __("Uploading {0} of {1}", [done + 1, items.filter((i) => i.status !== "canceled" && !(i.status === "error" && !i.retryable)).length])
    : failed ? __("{0} uploaded, {1} failed", [done, failed]) : __("{0} uploads complete", done);

  return (
    <div className="fixed bottom-4 right-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border bg-card shadow-xl" role="status" aria-live="polite">
      <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2 text-sm font-medium">
        {busy ? <Loader2Icon className="h-4 w-4 animate-spin text-primary" /> : failed ? <AlertCircleIcon className="h-4 w-4 text-destructive" /> : <CheckCircle2Icon className="h-4 w-4 text-emerald-500" />}
        <span className="truncate">{title}</span>
        <div className="ml-auto flex items-center">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? __("Expand") : __("Collapse")}>
            {collapsed ? <ChevronUpIcon className="h-4 w-4" /> : <ChevronDownIcon className="h-4 w-4" />}
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={busy ? () => loopar.confirm(__("Cancel the uploads in progress?"), cancelAll) : clear} aria-label={busy ? __("Cancel all") : __("Close")} title={busy ? __("Cancel all") : __("Close")}>
            <XIcon className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {!collapsed && (
        <ul className="max-h-72 overflow-y-auto py-1">
          {items.map((item) => {
            const Icon = iconOf({ name: item.name, type: item.file?.type }).icon;
            return (
              <li key={item.id} className="flex items-center gap-2.5 px-3 py-1.5 text-sm">
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className={cn("truncate", item.status === "canceled" && "text-muted-foreground line-through")} title={item.name}>{item.name}</div>
                  {item.status === "uploading" || item.status === "queued" ? (
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                    </div>
                  ) : (
                    <div className={cn("truncate text-xs", item.status === "error" ? "text-destructive" : "text-muted-foreground")} title={item.error || undefined}>
                      {item.status === "error" ? item.error : item.status === "canceled" ? __("Canceled") : fileSize(item.size)}
                    </div>
                  )}
                </div>
                {item.status === "done" && <CheckCircle2Icon className="h-4 w-4 shrink-0 text-emerald-500" />}
                {item.status === "error" && item.retryable && (
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => retry(item.id)} aria-label={__("Retry")} title={__("Retry")}><RotateCwIcon className="h-4 w-4" /></Button>
                )}
                {["queued", "uploading"].includes(item.status) && (
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => cancel(item.id)} aria-label={__("Cancel")} title={__("Cancel")}><XIcon className="h-4 w-4" /></Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
