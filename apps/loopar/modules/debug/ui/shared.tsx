/**
 * Small building blocks shared by the Debugger panels: the API helper,
 * formatting, and a few presentational pieces (panel, pill, empty state,
 * code block). Plain Tailwind on the theme tokens, like the other desk pages.
 */

import { loopar, useRealtime } from "loopar";
import { createEffect, createSignal, For, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cn } from "@cn/lib/utils";

type MaybeAccessor<T> = T | (() => T);
const read = <T,>(v: MaybeAccessor<T>): T => (typeof v === "function" ? (v as () => T)() : v);

/** loopar.call("Debugger", action) as a promise, without the freeze overlay. */
export function debugCall(action?, query: Record<string, any> = {}, { notifyError = true }: Record<string, any> = {}) {
  return loopar.call("Debugger", action, { query, freeze: false, notifyError });
}

/**
 * Load `action` now and whenever `query` (an accessor) or `deps` change
 * (filters, Refresh). Live updates don't poll: they arrive on the realtime
 * socket (useDebugStream). Returns an object whose `data`, `loading`, `error`
 * read reactively, plus `reload` and `setData`. `notifyError: false` when the
 * caller shows the error itself (no global error notice).
 */
export function useDebugData(action: string, query?: MaybeAccessor<Record<string, any>>, opts: { enabled?: MaybeAccessor<boolean>; deps?: () => any; notifyError?: boolean } = {}) {
  const { notifyError = true } = opts;
  const enabled = () => (opts.enabled === undefined ? true : read(opts.enabled));
  const [data, setDataSignal] = createSignal<any>(null, { ownedWrite: true });
  const [loading, setLoading] = createSignal<boolean>(untrack(enabled), { ownedWrite: true });
  const [error, setError] = createSignal<any>(null, { ownedWrite: true });
  let seq = 0;
  let current: any = null;

  const reload = async ({ quiet = false }: Record<string, any> = {}) => {
    if (!untrack(enabled)) return;
    const my = ++seq;
    if (!quiet) setLoading(true);
    try {
      const result = await debugCall(action, untrack(() => read(query)) || {}, { notifyError: notifyError && !quiet });
      if (my === seq) { current = result; setDataSignal(() => result); setLoading(false); setError(null); }
    } catch (e) {
      if (my === seq) { setLoading(false); setError(() => e); }
    }
  };

  createEffect(
    () => [enabled(), JSON.stringify(read(query) || {}), opts.deps?.()],
    ([on]) => { if (on) reload(); },
  );

  const setData = (fn: (prev: any) => any) => { current = fn(current); setDataSignal(() => current); };
  return {
    get data() { return data(); },
    get loading() { return loading(); },
    get error() { return error(); },
    reload,
    setData,
  };
}

/**
 * Subscribe to the Debugger's live channel (`debug:<kind>`): the core pushes
 * new requests, logs, errors and test progress over the realtime socket,
 * only to users allowed to open the Debugger. `kind`: requests | logs |
 * errors | test. `active` (an accessor) pauses it.
 */
export function useDebugStream(kind: string, handler: (payload?: any) => void, active: MaybeAccessor<boolean> = true) {
  useRealtime(() => (read(active) && kind ? `debug:${kind}` : null), handler);
}

/** Prepend streamed rows to a `{ total, rows }` result, keeping at most `max`. */
export function prependRows(data?, rows?, max = 300) {
  if (!rows?.length) return data;
  const base = data || { total: 0, rows: [] };
  const fresh = rows.slice().reverse();
  return { ...base, total: (base.total || 0) + rows.length, rows: [...fresh, ...(base.rows || [])].slice(0, max) };
}

// ─── Formatting ──────────────────────────────────────────────────────────────

export const fmtTime = (iso?) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleTimeString([], { hour12: false });
};

export const fmtDateTime = (iso?) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString([], { hour12: false });
};

export const fmtMs = (ms?) => {
  if (ms === null || ms === undefined) return "—";
  const n = Number(ms);
  if (n >= 1000) return `${(n / 1000).toFixed(2)} s`;
  if (n >= 100) return `${Math.round(n)} ms`;
  return `${n.toFixed(n < 10 ? 2 : 1)} ms`;
};

export const fmtDuration = (sec?) => {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s % 60}s`;
  return `${s}s`;
};

export function statusTone(status?) {
  const n = Number(status);
  if (!n) return "muted";
  if (n >= 500) return "danger";
  if (n >= 400) return "warning";
  if (n >= 300) return "info";
  return "success";
}

export function durationTone(ms?) {
  const n = Number(ms) || 0;
  if (n >= 1000) return "danger";
  if (n >= 300) return "warning";
  return "muted";
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

const TONES = {
  success: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  warning: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  danger: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
  info: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
  primary: "bg-primary/15 text-primary border-primary/30",
  muted: "bg-muted text-muted-foreground border-border",
};

export function Pill(props: { tone?: string; class?: string; title?: string; children?: JSX.Element }) {
  return (
    <span title={props.title} class={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none", TONES[props.tone || "muted"] || TONES.muted, props.class)}>
      {props.children}
    </span>
  );
}

export function Panel(props: { title?: JSX.Element; actions?: JSX.Element; class?: string; bodyClass?: string; children?: JSX.Element }) {
  return (
    <section class={cn("min-w-0 rounded-xl border border-border bg-card", props.class)}>
      {/* `"actions" in props`: reading props.actions to test it would build its elements twice. */}
      <Show when={props.title || "actions" in props}>
        <header class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <Show when={props.title}><h3 class="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{props.title}</h3></Show>
          <Show when={"actions" in props}><div class="flex flex-wrap items-center gap-2">{props.actions}</div></Show>
        </header>
      </Show>
      <div class={cn("min-w-0 p-4", props.bodyClass)}>{props.children}</div>
    </section>
  );
}

export function Empty(props: { children?: JSX.Element }) {
  return <div class="py-8 text-center text-sm text-muted-foreground">{props.children ?? "Nothing recorded yet."}</div>;
}

export function Code(props: { class?: string; children?: JSX.Element }) {
  return (
    <pre class={cn("max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed text-foreground", props.class)}>
      {props.children}
    </pre>
  );
}

export function KeyValues(props: { data?: Record<string, any> }) {
  const entries = () => Object.entries(props.data || {});
  return (
    <Show when={entries().length} fallback={<span class="text-xs text-muted-foreground">—</span>}>
      <dl class="grid grid-cols-[minmax(8rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
        <For each={entries()}>{([k, v]) => (
          <div class="contents">
            <dt class="truncate text-muted-foreground">{k}</dt>
            <dd class="break-all font-mono text-foreground">
              {v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v)}
            </dd>
          </div>
        )}</For>
      </dl>
    </Show>
  );
}

export const fieldClass = "h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring";

export function Select(props: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; class?: string }) {
  return (
    <select value={props.value} onChange={(e) => props.onChange(e.currentTarget.value)} class={cn(fieldClass, props.class)}>
      <For each={props.options}>{(o) => <option value={o.value} selected={o.value === props.value}>{o.label}</option>}</For>
    </select>
  );
}

/** Plain-text copy to clipboard with a short confirmation. */
export function CopyButton(props: { text: string; label?: string; class?: string }) {
  const [done, setDone] = createSignal(false, { ownedWrite: true });
  return (
    <button
      type="button"
      class={cn("rounded-md border border-border px-2 py-1 text-xs hover:bg-accent", props.class)}
      onClick={async () => {
        try { await navigator.clipboard.writeText(props.text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ }
      }}
    >
      {done() ? "Copied" : props.label || "Copy"}
    </button>
  );
}
