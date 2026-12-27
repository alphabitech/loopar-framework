import { useEffect, useRef, useSyncExternalStore } from "react";

/**
 * The desk's dock: one room on the right, where the panels of the screen (the
 * record's details, the designer's) and the AI assistant take turns. Each one
 * is drawn where it belongs, inside a `DockPanel`; this only knows which ones
 * can be shown now, for the tabs, and how each is brought or put away.
 */
export type DockId = "details" | "designer" | "assistant";

interface Entry { id: DockId; busy: boolean; show: () => void; hide: () => void }
interface State { entries: Entry[]; fullScreen: boolean }

const ORDER: DockId[] = ["details", "designer", "assistant"];
const EMPTY: State = { entries: [], fullScreen: false };
const listeners = new Set<() => void>();
let state = EMPTY;

const update = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((fn) => fn());
};
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export const useDock = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);

/** Offers a panel in the dock while `available`. */
export function useDockEntry(id: DockId, { available, busy = false, show, hide }: { available: boolean; busy?: boolean; show: () => void; hide: () => void }) {
  const latest = useRef({ show, hide });
  latest.current = { show, hide };
  useEffect(() => {
    if (!available) return;
    const entry: Entry = { id, busy, show: () => latest.current.show(), hide: () => latest.current.hide() };
    update({ entries: [...state.entries, entry].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)) });
    return () => update({ entries: state.entries.filter((e) => e !== entry) });
  }, [id, available, busy]);
}

/** The panel that was closed: opening the dock again brings it back. */
let closed: DockId | null = null;

/** Nothing in the dock: the page takes its room. */
export const closeDock = (id: DockId) => {
  closed = id;
  state.entries.forEach((e) => e.hide());
};
/** What can be shown now: over a full screen designer, not the record's details. */
export const offered = ({ entries, fullScreen }: State) => (fullScreen ? entries.filter((e) => e.id !== "details") : entries);
/** The panel that was closed, or the screen's own; without one, the assistant. */
export const openDock = () => {
  const of = (id: DockId | null) => offered(state).find((e) => e.id === id);
  (of(closed) ?? of("designer") ?? of("details") ?? of("assistant"))?.show();
};

/** The designer takes the whole screen: the dock grows with it, and only what goes with it is offered. */
export const setDockFullScreen = (fullScreen: boolean) => update({ fullScreen });

/**
 * What a screen shows in the dock, kept per kind of screen: `design` (a record
 * with a designer) or `record`. `designer` on a tab without the designer shows
 * the details.
 */
export type ScreenKind = "design" | "record";
export type ScreenPanel = "details" | "designer" | "none";
export const screenKey = (kind: ScreenKind) => `dock:${kind}`;
export const SCREEN_DEFAULT: Record<ScreenKind, ScreenPanel> = { design: "designer", record: "details" };
export const screenKind = (Document?: Record<string, any>): ScreenKind =>
  (/"element"\s*:\s*"designer"/.test(String(Document?.Entity?.doc_structure || "")) ? "design" : "record");

export const DOCK_WIDTH = { key: "dock:width", initial: 384, min: 300, max: 900 };
/** As CSS: never more than what leaves the page usable. */
export const dockWidth = (px: unknown) => {
  const width = Math.round(Number(px)) || DOCK_WIDTH.initial;
  return `min(${Math.min(DOCK_WIDTH.max, Math.max(DOCK_WIDTH.min, width))}px, 60vw)`;
};
