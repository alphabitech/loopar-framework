import { createEffect, createSignal, onSettled, Show, type Accessor, untrack } from "solid-js";
import { useLocation } from "@@tools/router/location";
import { LayoutGridIcon } from "@@tools/icons";
import Icon from "@icon";

import { APP_HOME, useDeskContext, useSaveDeskContext } from "./desk-context";

/** Shared app helpers of the desk chrome (sidebar, top-bar selector, launcher). */

export { APP_HOME };

/** The app's entry point: its home Desk Page, else the generic App Home. */
export const homePath = (app?) => app.home
  ? `/desk/${app.home}/view`
  : `/desk/${APP_HOME}/view?app=${encodeURIComponent(app.name)}`;

/**
 * Active app = the one the user is working in (desk-context.ts): it follows
 * where links are clicked, and changes on explicit moves (launcher, an app's
 * home or module page). Pages owned by no app keep the last one, persisted.
 */
export function useActiveApp(apps: Accessor<any[]>) {
  const context = useDeskContext(apps);
  const save = useSaveDeskContext(context);
  createEffect(
    () => { const c = context(); return `${c.here}|${c.app?.name}|${c.module}|${c.carried}`; },
    // Saving reads the persisted values to compare: a snapshot, not a dependency.
    () => { untrack(save); },
  );
  return () => context().app;
}

/** Short name for the rail label: the app's name, humanized ("my_app" → "My app"). */
export const appLabel = (app?) => {
  const s = String(app.name || "").replace(/[-_]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function AppIcon(props: { app: any; class?: string }) {
  return (
    <Show when={props.app.icon} fallback={<LayoutGridIcon class={props.class} />}>
      <Icon data={{ icon: props.app.icon }} class={props.class} />
    </Show>
  );
}

/** Closes a popover on navigation (Link takes no onClick without turning into a <button>). */
export function useCloseOnNavigate(): [Accessor<boolean>, (open: boolean) => void] {
  const [open, setOpen] = createSignal(false);
  const location = useLocation();
  createEffect(() => location().pathname + location().search, () => { setOpen(false); });
  return [open, setOpen];
}


/** Tile colors: fixed per app (hashed from its name), so each app keeps its color everywhere. */
const TILE_COLORS = [
  "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400",
  "bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-400",
  "bg-lime-500/15 text-lime-600 dark:text-lime-400",
  "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
];

export const tileColor = (app?) => {
  let h = 0;
  for (const ch of String(app.name || "")) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return TILE_COLORS[Math.abs(h) % TILE_COLORS.length];
};

/** Tailwind's lg breakpoint: the sidebar is fixed from here up; below it the desk is in phone/tablet layout. */
const DESKTOP_QUERY = "(min-width: 1024px)";

/** Whether the viewport is lg or wider (true on the server and before mount: desktop is the default render). */
export function useIsDesktop(): Accessor<boolean> {
  const [desktop, setDesktop] = createSignal(true);
  onSettled(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  });
  return desktop;
}

/**
 * Locks the page scroll while the caller is mounted. Counted, so two panels that
 * swap (the launcher and the app's modules) don't restore each other's value.
 */
let scrollLocks = 0;
export function useScrollLock() {
  onSettled(() => {
    if (scrollLocks++ === 0) document.body.style.overflow = "hidden";
    return () => {
      if (--scrollLocks === 0) document.body.style.overflow = "";
    };
  });
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Keyboard focus for a panel opened from the top bar: moves into it on open
 * (the panel itself, not its first field — on touch screens that would raise
 * the keyboard), keeps Tab cycling inside it, and gives focus back to the
 * button that opened it on close — unless focus already went elsewhere (the
 * other panel took it). Not a modal: the top bar stays usable.
 */
export function usePanelFocus(ref: { current: HTMLElement | null | undefined }) {
  onSettled(() => {
    const panel = ref.current;
    if (!panel) return;
    const trigger = document.activeElement as HTMLElement;
    panel.focus({ preventScroll: true });

    const onKeyDown = (e?) => {
      if (e.key !== "Tab") return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    panel.addEventListener("keydown", onKeyDown);

    return () => {
      panel.removeEventListener("keydown", onKeyDown);
      const active = document.activeElement;
      if ((!active || active === document.body) && trigger?.isConnected && trigger !== document.body) {
        trigger.focus({ preventScroll: true });
      }
    };
  });
}

/** Brings the active entry ([data-active], set by Link) of a scrollable list into view when `track` changes. */
export function useRevealActive(ref: { current: HTMLElement | null | undefined }, track: () => unknown) {
  createEffect(track, () => {
    queueMicrotask(() => ref.current?.querySelector("[data-active]")?.scrollIntoView({ block: "nearest" }));
  });
}
