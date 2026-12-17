import { createEffect, createSignal, For, onSettled, Show } from "solid-js";
import { Dynamic, Portal } from "@solidjs/web";
import type { JSX } from "@solidjs/web";
import { Monitor, Tablet, Smartphone, EyeIcon, XIcon } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

// Device widths for the preview frame. `null` = the full canvas width.
export const PREVIEW_DEVICES = [
  { name: "desktop", label: "Desktop", width: null, Icon: Monitor },
  { name: "tablet", label: "Tablet", width: 768, Icon: Tablet },
  { name: "mobile", label: "Mobile", width: 390, Icon: Smartphone },
];

// Standards-mode empty document (a src-less iframe is about:blank = quirks).
const FRAME_DOC = "<!DOCTYPE html><html><head><meta charset=\"utf-8\"></head><body><div id=\"lp-preview-root\"></div></body></html>";

const MARK = "data-lp-preview-style";

// What stays live in the preview: view state that never leaves the page
// (tabs, disclosures, toggles, typing). Everything else that would act —
// navigate, submit, save, open portaled popovers (they would render in the
// host document) — is swallowed before React sees it. Hover and focus are
// untouched, so the visual states remain.
const LIVE = [
  '[role="tab"]', '[role="checkbox"]', '[role="switch"]', '[role="radio"]',
  'input:not([type="submit"]):not([type="button"]):not([type="image"]):not([type="reset"])',
  "textarea", "label", "summary", "[contenteditable]",
  '[aria-controls][aria-expanded]:not([aria-haspopup])',
].join(",");
const ACTIONABLE = [
  "a[href]", "button", '[role="button"]', '[role="combobox"]', "[aria-haspopup]",
  'input[type="submit"]', 'input[type="button"]', 'input[type="image"]', 'input[type="reset"]',
].join(",");

// `root`: the preview frame's document, or the element holding the inline
// preview. Capture listeners on it run before React's handlers (registered
// higher up, at the app root, for the inline case they fire on the way back
// up) — stopping propagation there keeps them from firing. Returns a cleanup.
export const guardInteractions = (root?) => {
  if (!root) return () => {};
  const blocked = (target?) => {
    const el = target?.closest ? target : target?.parentElement;
    if (!el || el.closest(LIVE)) return false;
    return !!el.closest(ACTIONABLE);
  };

  // Pointer/mouse down: stop React (Radix opens on pointerdown) but keep the
  // default so the element still takes focus.
  const stopOnly = (e?) => blocked(e.target) && e.stopPropagation();
  const stopAndPrevent = (e?) => {
    if (!blocked(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onKey = (e?) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const el = e.target;
    // Enter in a single-line input would submit its form.
    const submitsForm = e.key === "Enter" && el?.tagName === "INPUT" && el.form;
    if (submitsForm || blocked(el)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const onSubmit = (e?) => { e.preventDefault(); e.stopPropagation(); };
  const listeners = [
    ...["pointerdown", "mousedown", "touchstart"].map(t => [t, stopOnly]),
    ...["click", "auxclick", "dblclick", "pointerup", "mouseup"].map(t => [t, stopAndPrevent]),
    ["submit", onSubmit],
    ["keydown", onKey],
  ];
  listeners.forEach(([t, fn]) => root.addEventListener(t, fn, true));
  return () => listeners.forEach(([t, fn]) => root.removeEventListener(t, fn, true));
};

// Mirrors the host page's stylesheets and theme onto the frame, so the frame
// renders with the same Tailwind build, fonts, theme variables and dark mode.
const syncFrame = (doc?) => {
  if (!doc?.head) return;
  doc.head.querySelectorAll(`[${MARK}]`).forEach(n => n.remove());
  document.head.querySelectorAll<HTMLLinkElement>('style, link[rel="stylesheet"]').forEach(node => {
    const copy = node.cloneNode(true) as HTMLLinkElement;
    if (copy.tagName === "LINK") copy.href = node.href;
    copy.setAttribute(MARK, "");
    doc.head.appendChild(copy);
  });

  const src = document.documentElement, dst = doc.documentElement;
  dst.className = src.className;
  for (const attr of ["style", "data-theme", "lang", "dir"]) {
    const v = src.getAttribute(attr);
    v == null ? dst.removeAttribute(attr) : dst.setAttribute(attr, v);
  }
  doc.body.className = document.body.className;
};

/**
 * Renders `children` inside an iframe (a portal, so contexts carry over).
 * The frame has its own viewport: media queries (`md:`, `lg:`), `vh` units and
 * fixed positioning resolve against the frame, not the browser window — what
 * a visitor on that device width would get.
 */
export function PreviewFrame(props: { width?: number | null; ref?: (el: HTMLIFrameElement) => void; onWidth?: (w: number) => void; onEscape?: () => void; children?: JSX.Element }) {
  let iframe!: HTMLIFrameElement;
  const [mount, setMount] = createSignal<HTMLElement | null>(null, { ownedWrite: true });

  const handleLoad = () => {
    const doc = iframe?.contentDocument;
    if (!doc) return;
    syncFrame(doc);
    guardInteractions(doc);
    // Keys typed inside the frame never reach the host window.
    if (props.onEscape) doc.addEventListener("keydown", (e) => { if (e.key === "Escape") props.onEscape(); });
    setMount(doc.getElementById("lp-preview-root"));
  };

  // Keep styles/theme in step with the host (HMR style updates, theme toggle).
  createEffect(mount, (el) => {
    if (!el) return;
    let frame = null;
    const resync = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        syncFrame(iframe?.contentDocument);
      });
    };
    const observer = new MutationObserver(resync);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  });

  // Report the actual frame width (desktop = whatever the canvas allows).
  onSettled(() => {
    if (!iframe || !props.onWidth) return;
    const ro = new ResizeObserver(() => props.onWidth(Math.round(iframe.getBoundingClientRect().width)));
    ro.observe(iframe);
    return () => ro.disconnect();
  });

  return (
    <>
      <iframe
        ref={(el) => { iframe = el; props.ref?.(el); }}
        title={__("Preview")}
        srcdoc={FRAME_DOC}
        onLoad={handleLoad}
        class="mx-auto block border-0 bg-background transition-[width] duration-200"
        // Fills its box and scrolls inside, like a device viewport. Sizing it
        // to its content would make `vh` sections (min-h-screen heroes) grow
        // with the frame forever.
        style={{ width: props.width ? `${props.width}px` : "100%", "max-width": "100%", height: "100%" }}
      />
      <Show when={mount()}>{(el) => <Portal mount={el()}>{props.children}</Portal>}</Show>
    </>
  );
}

export function DeviceSelector(props: { device: string; onChange: (name: string) => void; frameWidth?: number | null }) {
  return (
    <div class="flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <div role="tablist" class="flex items-center gap-0.5 rounded-md bg-muted/50 p-0.5">
        <For each={PREVIEW_DEVICES}>{(d) => (
          <button
            type="button"
            role="tab"
            aria-selected={props.device === d.name ? "true" : "false"}
            title={__(d.label)}
            class={cn(
              "flex items-center gap-1.5 rounded px-2 py-1 font-medium transition-colors",
              props.device === d.name ? "bg-background text-foreground shadow-sm" : "hover:text-foreground",
            )}
            onClick={() => props.onChange(d.name)}
          >
            <Dynamic component={d.Icon} class="h-3.5 w-3.5" />
            <span>{__(d.label)}</span>
          </button>
        )}</For>
      </div>
      <Show when={props.frameWidth}><span class="tabular-nums">{props.frameWidth}px</span></Show>
    </div>
  );
}

/**
 * Full-screen preview. The page renders in its own frame (its own viewport),
 * so it is shown as its own window over the designer, which stays mounted
 * underneath untouched.
 */
export function PreviewModal(props: { open: boolean; title?: string; onClose: () => void; ref?: (el: HTMLIFrameElement) => void; children?: JSX.Element }) {
  const [device, setDevice] = createSignal("desktop", { ownedWrite: true });
  const [frameWidth, setFrameWidth] = createSignal<number | null>(null, { ownedWrite: true });

  createEffect(() => props.open, (open) => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      props.onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  });

  return (
    <Show when={props.open}>
      <Portal>
        <div role="dialog" aria-modal="true" aria-label={__("Preview")} class="fixed inset-0 z-[100] flex flex-col bg-background dark:bg-background-dark">
          <div class="grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-border px-3">
            <div class="flex min-w-0 items-center gap-2 text-sm">
              <EyeIcon class="h-4 w-4 shrink-0 text-muted-foreground" />
              <span class="font-medium">{__("Preview")}</span>
              <Show when={props.title}><span class="truncate text-muted-foreground">{props.title}</span></Show>
            </div>
            <DeviceSelector device={device()} onChange={setDevice} frameWidth={frameWidth()} />
            <div class="flex items-center justify-end gap-3">
              <span class="hidden text-xs text-muted-foreground lg:inline" title={__("Tabs, toggles and inputs stay interactive; links and actions do nothing here.")}>
                {__("Links and actions are disabled")}
              </span>
              <button
                type="button"
                class="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                title={__("Close preview (Esc)")}
                onClick={() => props.onClose()}
              >
                <kbd class="rounded border border-border px-1 text-[10px] leading-4">Esc</kbd>
                <XIcon class="h-4 w-4" />
              </button>
            </div>
          </div>
          <div class="min-h-0 flex-1 bg-muted/30">
            <PreviewFrame
              ref={props.ref}
              onWidth={setFrameWidth}
              onEscape={() => props.onClose()}
              width={PREVIEW_DEVICES.find((d) => d.name === device())?.width}
            >
              {props.children}
            </PreviewFrame>
          </div>
        </div>
      </Portal>
    </Show>
  );
}
