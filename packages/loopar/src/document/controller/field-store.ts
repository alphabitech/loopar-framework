import { createSignal } from "solid-js";

/**
 * Per-document registry of rendered fields:
 *   refs — live ref of each rendered field (not reactive).
 *   meta — runtime overrides of a field (`hidden`, `onChange`...) as immutable
 *          snapshots: reading one (`getFieldMeta`, `useFieldMeta()`) tracks
 *          the store, so a change re-runs what read it.
 */
const capitalize = (s?) => s.charAt(0).toUpperCase() + s.slice(1);

export function createFieldStore() {
  const refs = new Map<any, any>();
  const listeners = new Set<any>();
  let meta: Record<string, any> = {};
  let batching = 0;
  let dirty = false;
  // Writes may come from a view's body (setFieldDf while it renders).
  const [version, bump] = createSignal(0, { ownedWrite: true });

  const emit = () => {
    if (batching) { dirty = true; return; }
    bump((v) => v + 1);
    for (const l of listeners) l();
  };

  const store = {
    /* ------------------------------------------------------------ refs */
    registerRef(name?, ref?) {
      if (!name) return;
      if (ref === null || ref === undefined) refs.delete(name);
      else refs.set(name, ref);
    },
    unregisterRef(name?) { refs.delete(name); },
    getRef(name?) { return refs.get(name); },
    hasRef(name?) { return refs.has(name); },

    /* ------------------------------------------------------------ meta */
    subscribe(listener?) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getMeta() { version(); return meta; },
    getFieldMeta(name?) { version(); return meta[name]; },

    setMeta(name?, patch?) {
      if (!name) return;
      meta = { ...meta, [name]: { ...(meta[name] || {}), ...patch } };
      emit();
    },
    setMetaData(name?, attr?, value?) {
      const current: Record<string, any> = meta[name]?.data || {};
      store.setMeta(name, { data: { ...current, [attr]: value } });
    },
    on(name?, event?, callback?) {
      store.setMeta(name, { ["on" + capitalize(event)]: callback });
    },
    off(name?, event?) {
      const key = "on" + capitalize(event);
      if (!meta[name] || !(key in meta[name])) return;
      const { [key]: _, ...rest } = meta[name];
      meta = { ...meta, [name]: rest };
      emit();
    },
    batch(fn?) {
      batching++;
      try { fn(); } finally {
        batching--;
        if (!batching && dirty) { dirty = false; emit(); }
      }
    },
    reset() {
      refs.clear();
      meta = {};
      emit();
    },
  };

  return store;
}
