import { useCallback, useContext, useState, useSyncExternalStore } from 'react';
import PersistStateContext from './persist-state-context';
import type { PersistScope } from './persist-state-store';

/** Stable no-op subscription for the (unexpected) no-provider case. */
const noopSubscribe = () => () => {};

/**
 * Persisted UI state.
 *
 * @param {string|null} key - Unique key within its scope; null keeps the
 * value in component state only (nothing stable to persist it under).
 * @param {*} [defaultValue] - Value to report when the key was never set.
 * @param {{ scope?: 'context' | 'workspace' }} [options] - `context` (default):
 * belongs to the active entity and resets when it changes; `workspace`: a
 * desk-wide choice (sidebar, active app, open modules).
 * @returns {[*, (next:*|((prev:*)=>*)) => void]} `[value, setValue]`
 */
export default function usePersistState(key?, defaultValue?, { scope = 'context' }: { scope?: PersistScope } = {}) {
  const store = useContext(PersistStateContext);
  const persisted = key !== null && key !== undefined && !!store;
  const subscribe = persisted ? store.subscribe : noopSubscribe;

  const getSnapshot = useCallback(() => (persisted ? store.get(key, scope) : undefined), [persisted, store, key, scope]);
  const raw = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const [local, setLocal] = useState(defaultValue);
  const value = persisted ? (raw === undefined ? defaultValue : raw) : local;

  const setValue = useCallback(
    (next) => {
      if (!persisted) {
        setLocal((prev) => (typeof next === 'function' ? next(prev) : next));
        return;
      }
      store.set(key, typeof next === 'function' ? next(store.get(key, scope)) : next, scope);
    },
    [persisted, store, key, scope]
  );

  return [value, setValue];
}

/** Name the active context (entity) for the persisted state below this point. */
export function usePersistContext(ctx?: string | null) {
  const store = useContext(PersistStateContext);
  store?.setContext?.(ctx);
}
