/**
 * The form context and its read hooks, apart from `form-provider.tsx` on purpose:
 * Meta (every element, web pages included), inputs and desk chrome only *read*
 * the form, and must not pull the form engine + zod into chunks that never
 * mount a FormProvider. Only type imports of the engine here.
 */
import { createContext, createSignal, useContext, type Accessor } from "solid-js";
import type { LooparForm, FieldValues } from "@@tools/form/create-form";

export type { FieldValues };

/** Reference to the document / screen context that receives submit. */
export interface LooparFormDocRef {
  save?: (values: FieldValues) => void | Promise<void>;
  Form?: LooparForm;
  /** In real documents this is often a subset of `FormState` or a custom map. */
  formFields?: unknown;
  /** The document's meta (Entity, data) when the form belongs to a document view. */
  Document?: any;
}

export type LooparBaseFormContext = LooparForm & {
  docRef?: LooparFormDocRef | null;
};

export const BaseFormContext = createContext<LooparBaseFormContext | null>(null);

/** Live form values (a store: reading a field tracks it), or `undefined` outside a form. */
export function useFormValues(): FieldValues | undefined {
  return useContext(BaseFormContext)?.values;
}

export function useFormContext(): LooparBaseFormContext {
  const ctx = useContext(BaseFormContext);
  if (!ctx) {
    throw new Error("useFormContext must be used within FormWrapper / FormProvider.");
  }
  return ctx;
}

/* ------------------------------------------------------------------------ *
 * Forms inside a document (the `form` element: a page's contact form, the
 * profile's "updateInfo"): each has its own provider, so the rest of the
 * document can't read it through the context. They publish their live values
 * on the document's controller, under their key (action or name), and any
 * component of the same document reads them with `useNamedFormValues`.
 * ------------------------------------------------------------------------ */
type NamedForms = { values: Map<string, FieldValues | undefined>; version: Accessor<number>; bump: () => void };
const namedForms = new WeakMap<object, NamedForms>();

function namedFormsOf(owner: object): NamedForms {
  let store = namedForms.get(owner);
  if (!store) {
    const [version, setVersion] = createSignal(0, { ownedWrite: true });
    store = { values: new Map(), version, bump: () => setVersion((v) => v + 1) };
    namedForms.set(owner, store);
  }
  return store;
}

/** A form element publishes its live values under `key` on `owner` (the document's controller). */
export function publishFormValues(owner: object | null | undefined, key: string | null | undefined, values: FieldValues | undefined) {
  if (!owner || !key) return;
  const store = namedFormsOf(owner);
  store.values.set(key, values);
  store.bump();
}

/** Live values of the form `key` of the document `owner` (accessor), `undefined` until it mounts. */
export function useNamedFormValues(owner: object | null | undefined, key: string): Accessor<FieldValues | undefined> {
  const store = owner ? namedFormsOf(owner) : null;
  return () => {
    if (!store) return undefined;
    store.version();
    return store.values.get(key);
  };
}
