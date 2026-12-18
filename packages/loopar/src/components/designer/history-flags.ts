import { useSyncExternalStore } from "react";

/**
 * The designer's undo/redo availability and unsaved flag, as a store. They
 * change with the first edit and on save; kept as BaseDesigner state, each
 * change rendered the whole designer (canvas and property editor). Only the
 * toolbar buttons and the badge read them.
 */
export type HistoryFlags = { canUndo: boolean; canRedo: boolean; unsaved: boolean };

export function createHistoryFlags(initial: HistoryFlags) {
  let flags = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => flags,
    set(partial: Partial<HistoryFlags>) {
      const next = { ...flags, ...partial };
      if (next.canUndo === flags.canUndo && next.canRedo === flags.canRedo && next.unsaved === flags.unsaved) return;
      flags = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export type HistoryFlagsStore = ReturnType<typeof createHistoryFlags>;

const NONE: HistoryFlags = { canUndo: false, canRedo: false, unsaved: false };
const noSubscription = () => () => {};

export function useHistoryFlags(store?: HistoryFlagsStore | null): HistoryFlags {
  return useSyncExternalStore(
    store ? store.subscribe : noSubscription,
    () => (store ? store.get() : NONE),
    () => (store ? store.get() : NONE),
  );
}
