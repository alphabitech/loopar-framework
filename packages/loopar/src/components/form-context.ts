/**
 * The form context and its read hooks, apart from `form-provider.tsx` on purpose:
 * Meta (every element, web pages included), inputs and desk chrome only *read*
 * the form, and must not pull react-hook-form + zod into chunks that never
 * mount a FormProvider. Only type imports from react-hook-form here.
 */
import { createContext, useContext, useSyncExternalStore } from "react";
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
export function useFormValues(): FieldValues | undefined {
  return useContext(BaseFormContext)?.values;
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
