import { createContext, useContext, useEffect, useRef } from "react";
import type { EntityDefinition, FieldName, FieldValues } from "@global/definition-values";

/**
 * Leaf module (imports nothing from the app) so the context keeps its identity
 * when the provider or an importer re-runs under HMR.
 */

export const FormContext = createContext<any>(null);

/**
 * A form's values: those of its entity's fields when the definition is given
 * (`useForm<typeof definition>()`), any otherwise.
 */
export type FormValues<D = any> = unknown extends D ? Record<string, any>
  : D extends EntityDefinition ? FieldValues<D> : Record<string, any>;

/**
 * Fields of the entity an extension extends, merged into its form as
 * `<extends_field>__<field>` (entity-extensions.ts).
 */
type ExtendedField<D> = D extends { readonly extends_field: infer P extends string } ? `${P}__${string}` : never;

/** A form's field names: its entity's, or any string. */
export type FormField<D = any> = unknown extends D ? string
  : D extends EntityDefinition ? FieldName<D> | ExtendedField<D> : string;

/** One field's value (an extended entity's: any). */
export type FormValue<D, K> = K extends keyof FormValues<D> ? FormValues<D>[K] : any;

/** What `useForm()` gives (FormProvider binds it to the form controller). */
export interface FormApi<D = any> {
  /** All the form's values, or one field's. */
  getValue(): FormValues<D>;
  getValue<K extends FormField<D>>(name: K): FormValue<D, K>;
  /** Marks the form dirty. */
  setValue<K extends FormField<D>>(name: K, value: FormValue<D, K>): void;
  setError(name: FormField<D>, error: { type?: string; message?: string }): void;
  getFormValues(toSave?: boolean): FormValues<D> & Record<string, any>;
  /** The field's element (its meta), or null. */
  getField(name: FormField<D>): any;
  save(...args: any[]): Promise<any>;
  send(...args: any[]): Promise<any>;
  validate(...args: any[]): any;
  hasChanges(...args: any[]): boolean;
  checkChanges(...args: any[]): any;
  onFormEvent(event: string, listener: (...args: any[]) => any): () => void;
  /** The form controller. */
  ctrl: any;
  /** The react-hook-form instance. */
  readonly form: any;
  /** Changes after a server re-base (useServerSync). */
  version: number;
}

/**
 * The form API. Given the entity's definition, field names and values are
 * typed:
 *
 *   import type definition from "../invoice.def.ts";
 *   const { getValue } = useForm<typeof definition>();
 *   getValue("status");   // "Draft" | "Sent" | …
 */
export function useForm<D extends EntityDefinition = any>(): FormApi<D> {
  const api = useContext(FormContext);
  if (!api) throw new Error("useForm() must be used inside a form entry (form, view, auth, installer, report).");
  return api;
}

/**
 * Subscribes to the form lifecycle while the caller is mounted (inline objects are safe: ref + keys).
 *   useFormEvents({
 *     validate:   (values, ctrl) => "msg" | { field, message } | [...] | undefined,
 *     beforeSend: (values, ctrl, { action }) => false to cancel,
 *     afterSend:  (r, ctrl, { action }),   sendError: (e, ctrl, { action }),
 *     beforeSave, afterSave, saveError     // same, only when the send comes from save()
 *   })
 */
export function useFormEvents(listeners?) {
  const { onFormEvent } = useForm();
  const ref = useRef(listeners);
  ref.current = listeners || {};
  const key = Object.keys(listeners || {}).sort().join("|");

  useEffect(() => {
    const events = key ? key.split("|") : [];
    const offs = events.map((event) => onFormEvent(event, (...args) => ref.current[event]?.(...args)));
    return () => offs.forEach((off) => off());
  }, [onFormEvent, key]);
}
