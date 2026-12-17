/*
 * Shared state of the desk launcher: whether it is open, the user's pins, the
 * last app badges. Kept apart from the launcher so this module keeps its state
 * when the components hot-swap.
 */
import { createSignal } from "solid-js";

/**
 * A tiny shared store: state shared by every launcher piece (top bar, drawer,
 * dock) and kept across closes. `get()` is reactive (a signal read); the
 * value written is readable at once (`current`), before Solid flushes.
 */
function createStore(initial?) {
  let current = initial;
  const [value, setValue] = createSignal<any>(initial, { ownedWrite: true });
  const listeners = new Set<any>();
  return {
    get: () => { value(); return current; },
    set: (next?) => {
      current = typeof next === "function" ? next(current) : next;
      setValue(() => current);
      listeners.forEach(l => l());
    },
    subscribe: (listener?) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The user's saved pins. `undefined` = not touched in this page load: __META__.desk_pins applies. */
export const pinStore = createStore(undefined);
/** Whether the launcher is open: the logo, Mod+J, the drawer picker and the dock all drive it. */
export const openStore = createStore(false);
/** Last badges the server returned (`{ app: { count, label } }`), refreshed on every open. */
export const badgeStore = createStore({});

export const openLauncher = () => openStore.set(true);
export const closeLauncher = () => openStore.set(false);
export const toggleLauncher = () => openStore.set(o => !o);

/** The desk pages and records the user opened, newest first (per browser). */
const RECENT_KEY = "loopar-desk-recent-pages";

export const readRecent = () => {
  try {
    const value = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

export const writeRecent = (items?) => {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(items));
  } catch {
    // Storage unavailable (private mode, blocked): recents are a convenience.
  }
};
