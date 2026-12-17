/**
 * The form context and its read hooks, apart from `form-provider.tsx` on purpose:
 * Meta (every element, web pages included), inputs and desk chrome only *read*
 * the form, and must not pull react-hook-form + zod into chunks that never
 * mount a FormProvider. Only type imports from react-hook-form here.
 */
import { createContext, useCallback, useContext, useRef, useSyncExternalStore } from "react";
import type { UseFormReturn, FieldValues } from "react-hook-form";

/** Reference to the document / screen context that receives submit. */
export interface LooparFormDocRef {
  save?: (values: FieldValues) => void | Promise<void>;
  Form?: UseFormReturn<FieldValues>;
  /** In real documents this is often a subset of `FormState` or a custom map. */
  formFields?: unknown;
  /** The document's meta (Entity, data) when the form belongs to a document view. */
  Document?: any;
}

export type LooparBaseFormContext = UseFormReturn<FieldValues> & {
  values: FieldValues | undefined;
  docRef?: LooparFormDocRef | null;
};

export const BaseFormContext = createContext<LooparBaseFormContext | undefined>(
  undefined,
);

/** Live form values, or `undefined` outside a form (safe anywhere). */
/**
 * The form's live values, by context: its readers render with every change.
 * A view of the form (a child-table row, the element editor) provides its
 * own. Prefer useFormValuesOf() when a few fields are enough.
 */
export const FormValuesContext = createContext<FieldValues | undefined>(undefined);

export function useFormValues(): FieldValues | undefined {
  return useContext(FormValuesContext);
}

/* ------------------------------------------------------------------------ *
 * The form's values as a store, for readers that need a few fields.
 * BaseFormContext carries every value, so each of its readers renders on
 * every keystroke; a reader of this source renders only when the fields it
 * asked for change (Meta: the fields of its `display_on` / `required_on`).
 * A view of the form (a child-table row, the element editor's unprefixed
 * names) gives its children a source derived from its parent's.
 * ------------------------------------------------------------------------ */
export type FormValuesSource = {
  get: () => FieldValues | undefined;
  subscribe: (listener: () => void) => () => void;
};

export const FormValuesSourceContext = createContext<FormValuesSource | undefined>(undefined);

/** A source whose values the owner replaces with `set` (FormProvider). */
export function createFormValuesSource(initial?: FieldValues) {
  let values = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => values,
    set(next?: FieldValues) {
      if (next === values) return;
      values = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/**
 * The form context seen through `view` (a child-table row, unprefixed names):
 * `values` maps the form's current values, the rest is the form's own.
 */
export function viewFormContext(ctx: LooparBaseFormContext | undefined, view: (values: FieldValues) => FieldValues | undefined): LooparBaseFormContext | undefined {
  if (!ctx) return ctx;
  const out = Object.create(ctx) as LooparBaseFormContext;
  Object.defineProperty(out, "values", { get: () => view(ctx.values || {}), enumerable: true });
  return out;
}

/** A view of `parent`: the same changes, its values mapped by `view`. */
export function deriveFormValuesSource(parent: FormValuesSource | undefined, view: (values: FieldValues) => FieldValues | undefined): FormValuesSource | undefined {
  return parent && { get: () => view(parent.get() || {}), subscribe: parent.subscribe };
}

const NO_SUBSCRIPTION = () => () => {};
const NO_FIELDS: Record<string, any> = Object.freeze({});

/**
 * The values of `names` in the enclosing form, or `undefined` outside one.
 * Renders again only when one of them changes.
 */
export function useFormValuesOf(names: readonly string[]): Record<string, any> | undefined {
  const source = useContext(FormValuesSourceContext);
  const last = useRef<Record<string, any> | null>(null);
  const key = names.join("\u0000");
  const getSnapshot = useCallback(() => {
    if (!source) return undefined;
    if (!names.length) return NO_FIELDS;
    const values = source.get() || {};
    const prev = last.current;
    if (prev && names.every((name) => Object.is(prev[name], values[name]))) return prev;
    const next: Record<string, any> = {};
    for (const name of names) next[name] = values[name];
    last.current = next;
    return next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, key]);
  return useSyncExternalStore(source && names.length ? source.subscribe : NO_SUBSCRIPTION, getSnapshot, getSnapshot);
}

export function useFormContext(): LooparBaseFormContext {
  const ctx = useContext(BaseFormContext);
  if (ctx === undefined) {
    throw new Error(
      "useFormContext must be used within FormWrapper / FormProvider.",
    );
  }
  return ctx;
}

/* ------------------------------------------------------------------------ *
 * Forms inside a document (the `form` element: a page's contact form, the
 * profile's "updateInfo"): each has its own provider, so the rest of the
 * document can't read it through the context. They publish their live values
 * on the document's controller, under their key (action or name), and any
 * component of the same document reads them with `useNamedFormValues`.
 * A store per controller: a keystroke re-renders only the readers of that form.
 * ------------------------------------------------------------------------ */
type NamedForms = { values: Map<string, FieldValues | undefined>; listeners: Set<() => void> };
const namedForms = new WeakMap<object, NamedForms>();

function namedFormsOf(owner: object): NamedForms {
  let store = namedForms.get(owner);
  if (!store) {
    store = { values: new Map(), listeners: new Set() };
    namedForms.set(owner, store);
  }
  return store;
}

/** A form element publishes its live values under `key` on `owner` (the document's controller). */
export function publishFormValues(owner: object | null | undefined, key: string | null | undefined, values: FieldValues | undefined) {
  if (!owner || !key) return;
  const store = namedFormsOf(owner);
  store.values.set(key, values);
  store.listeners.forEach((listener) => listener());
}

/** Live values of the form `key` of the document `owner`, or `undefined` until it mounts. */
export function useNamedFormValues(owner: object | null | undefined, key: string): FieldValues | undefined {
  const store = owner ? namedFormsOf(owner) : null;
  return useSyncExternalStore(
    (listener) => {
      if (!store) return () => {};
      store.listeners.add(listener);
      return () => { store.listeners.delete(listener); };
    },
    () => store?.values.get(key),
    () => undefined,
  );
}
