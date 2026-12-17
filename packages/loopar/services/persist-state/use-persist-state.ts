import { createSignal, onSettled, useContext, type Accessor } from 'solid-js';
import PersistStateContext from './persist-state-context';
import type { PersistScope } from './persist-state-store';

type MaybeAccessor<T> = T | (() => T);
const read = <T,>(v: MaybeAccessor<T>): T => (typeof v === 'function' ? (v as () => T)() : v);

/**
 * Persisted UI state: `[value, setValue]`, `value` an accessor.
 *
 * @param key - Unique key within its scope (a value or an accessor); null keeps
 * the value in local state only (nothing stable to persist it under).
 * @param defaultValue - Value to report when the key was never set.
 * @param options.scope - `context` (default): belongs to the active entity and
 * resets when it changes; `workspace`: a desk-wide choice (sidebar, active
 * app, open modules).
 */
export default function usePersistState<T = any>(
  key?: MaybeAccessor<string | null | undefined>,
  defaultValue?: T,
  { scope = 'context' }: { scope?: PersistScope } = {},
): [Accessor<T>, (next: T | ((prev: T) => T)) => void] {
  const store = useContext(PersistStateContext);
  // Bumped on every store change: reads below re-run then.
  const [version, setVersion] = createSignal(0, { ownedWrite: true });
  const [local, setLocal] = createSignal<any>(defaultValue);

  if (store) {
    onSettled(() => store.subscribe(() => setVersion((v) => v + 1)));
  }

  const persisted = () => {
    const k = read(key);
    return k !== null && k !== undefined && !!store;
  };

  const value: Accessor<T> = () => {
    if (!persisted()) return local();
    version();
    const raw = store.get(read(key), scope);
    return raw === undefined ? defaultValue : raw;
  };

  const setValue = (next: T | ((prev: T) => T)) => {
    if (!persisted()) {
      setLocal((prev) => (typeof next === 'function' ? (next as (p: T) => T)(prev) : next) as any);
      return;
    }
    const k = read(key);
    const prev = store.get(k, scope) ?? defaultValue;
    store.set(k, typeof next === 'function' ? (next as (p: T) => T)(prev) : next, scope);
  };

  return [value, setValue];
}

/** Name the active context (entity) for the persisted state below this point. */
export function usePersistContext(ctx?: string | null) {
  const store = useContext(PersistStateContext);
  store?.setContext?.(ctx);
}
