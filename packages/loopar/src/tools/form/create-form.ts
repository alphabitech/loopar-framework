/**
 * Loopar's form engine on Solid stores: the values and the errors are stores,
 * so reading `form.values.name` (or `form.watch("name")()`) tracks that field
 * alone. Its method names follow the old react-hook-form surface that the
 * form controller and the inputs call (getValues, setValue, reset, setError,
 * trigger, handleSubmit…), so they read the same.
 *
 * Field names are flat (`customer`) or dotted paths (`items.0.qty`).
 */
import { createSignal, createStore, deep, snapshot, untrack, type Accessor } from "solid-js";
import { isEqual } from "es-toolkit/predicate";

export type FieldValues = Record<string, any>;
export interface FieldError { type?: string; message?: string }
export type FieldErrors = Record<string, FieldError | undefined>;

/** Validation of all the values: errors by field name (none when valid). */
export type Resolver<V extends FieldValues = FieldValues> =
  (values: V) => { values: V; errors: FieldErrors } | Promise<{ values: V; errors: FieldErrors }>;

export interface FieldState {
  error?: FieldError;
  invalid: boolean;
  isDirty: boolean;
}

export interface SetValueOptions {
  shouldDirty?: boolean;
  shouldValidate?: boolean;
}

export interface ResetOptions {
  /** Keep the current values (only the dirty state is reset: they become the new defaults). */
  keepValues?: boolean;
  /** Keep the defaults (the values change, the form compares against the old defaults). */
  keepDefaultValues?: boolean;
  keepErrors?: boolean;
}

export interface FormState {
  /** The values the form compares against (what it was created or last reset with). */
  readonly defaultValues: FieldValues;
  readonly errors: FieldErrors;
  readonly isDirty: boolean;
  readonly dirtyFields: Record<string, boolean>;
  readonly isSubmitting: boolean;
  readonly isSubmitted: boolean;
  readonly isValid: boolean;
}

export interface LooparForm<V extends FieldValues = FieldValues> {
  /** Live values (a store). */
  readonly values: V;
  /** Live errors by field name (a store). */
  readonly errors: FieldErrors;
  getValues(): V;
  getValues(name: string): any;
  setValue(name: string, value: any, options?: SetValueOptions): void;
  /** An accessor of one field's value, or of all the values. */
  watch(name?: string): Accessor<any>;
  reset(values?: Partial<V>, options?: ResetOptions): void;
  resetField(name: string): void;
  setError(name: string, error: FieldError): void;
  clearErrors(name?: string | string[]): void;
  getFieldState(name: string, _formState?: unknown): FieldState;
  /** Validates the form (or the fields named); true when valid. */
  trigger(name?: string | string[]): Promise<boolean>;
  handleSubmit(onValid: (values: V) => unknown, onInvalid?: (errors: FieldErrors) => unknown): (event?: Event) => Promise<void>;
  /** For an input not bound through FormField: its name and change handler. */
  register(name: string): { name: string; onChange: (event: any) => void; onBlur: () => void };
  /** Called after every change of a value (outside any tracking scope). */
  subscribe(listener: (values: V, name?: string) => void): () => void;
  readonly formState: FormState;
  /** The form itself: the old `control` handle (FormField, form controller). */
  readonly control: LooparForm<V>;
}

export interface CreateFormOptions<V extends FieldValues> {
  defaultValues?: Partial<V>;
  resolver?: Resolver<V>;
}

function getPath(source: any, path: string) {
  if (source == null) return undefined;
  if (!path.includes(".")) return source[path];
  let node = source;
  for (const key of path.split(".")) {
    if (node == null) return undefined;
    node = node[key];
  }
  return node;
}

function setPath(target: any, path: string, value: any) {
  if (!path.includes(".")) {
    target[path] = value;
    return;
  }
  const keys = path.split(".");
  let node = target;
  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (node[key] == null || typeof node[key] !== "object") node[key] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    node = node[key];
  }
  node[keys[keys.length - 1]] = value;
}

/** A plain copy: the defaults must not share objects with the live store. */
const clone = <T,>(value: T): T => {
  if (value == null || typeof value !== "object") return value;
  if (value instanceof Date || value instanceof File || value instanceof Blob) return value;
  try { return structuredClone(value); } catch { return Array.isArray(value) ? [...value] as T : { ...value }; }
};

/** The value of an input's change: an event's target value (or files), else the value itself. */
export function eventValue(event: any) {
  if (event && typeof event === "object" && "target" in event && event.target && typeof event.target === "object") {
    const target = event.target as HTMLInputElement;
    if (target.type === "checkbox") return target.checked;
    return target.files && target.type === "file" ? target.files : target.value;
  }
  return event;
}

export function createForm<V extends FieldValues = FieldValues>(options: CreateFormOptions<V> = {}): LooparForm<V> {
  let defaults: V = clone((options.defaultValues || {}) as V);
  // Solid's reads lag its writes until the next flush; the form's own methods
  // (getValues right after setValue, in the same handler) read these plain
  // mirrors, written in the same step as the stores. Components read the stores.
  let current: V = clone(defaults);
  let currentErrors: FieldErrors = {};
  const [values, setStoreValues] = createStore<V>(clone(defaults) as any);
  const [errors, setStoreErrors] = createStore<FieldErrors>({});
  const setValues = (write: (draft: V) => void) => {
    write(current);
    setStoreValues((draft) => { write(draft); });
  };
  const setErrors = (write: (draft: FieldErrors) => void) => {
    write(currentErrors);
    setStoreErrors((draft) => { write(draft); });
  };
  const [submitting, setSubmitting] = createSignal(false, { ownedWrite: true });
  const [submitted, setSubmitted] = createSignal(false, { ownedWrite: true });
  // Bumped when the defaults change (reset), so dirty state re-reads them.
  const [defaultsVersion, setDefaultsVersion] = createSignal(0, { ownedWrite: true });
  const listeners = new Set<(values: V, name?: string) => void>();

  const read = (): V => clone(current);
  const notify = (name?: string) => {
    if (!listeners.size) return;
    const snapshotNow = read();
    for (const listener of listeners) untrack(() => listener(snapshotNow, name));
  };

  const isFieldDirty = (name: string) => {
    defaultsVersion();
    getPath(values, name);
    return !isEqual(getPath(current, name), getPath(defaults, name));
  };

  /** Sets the errors found for `names` (all the errors when no names). */
  const applyErrors = (found: FieldErrors, names?: string[]) => {
    setErrors((draft) => {
      for (const key of names ?? Object.keys(draft)) if (!found[key]) delete draft[key];
      for (const key of names ?? Object.keys(found)) if (found[key]) draft[key] = found[key];
    });
  };

  const validate = async (names?: string[]) => {
    if (!options.resolver) return !Object.values(currentErrors).some(Boolean);
    const { errors: found } = await options.resolver(read());
    applyErrors(found, names);
    return !(names ?? Object.keys(found)).some((name) => found[name]);
  };

  const form: LooparForm<V> = {
    get values() { return values; },
    get errors() { return errors; },

    getValues(name?: string) {
      return name ? clone(getPath(current, name)) : read();
    },

    setValue(name, value, opts = {}) {
      setValues((draft) => { setPath(draft, name, value); });
      if (opts.shouldValidate) void validate([name]);
      else if (currentErrors[name]) setErrors((draft) => { delete draft[name]; });
      notify(name);
    },

    watch(name?: string) {
      return name ? () => getPath(values, name) : () => values;
    },

    reset(next, opts = {}) {
      if (opts.keepValues) {
        defaults = clone(read());
      } else {
        const target = clone((next ?? defaults) as V);
        if (!opts.keepDefaultValues && next) defaults = clone(target);
        setValues((draft) => {
          for (const key of Object.keys(draft)) if (!(key in target)) delete (draft as any)[key];
          Object.assign(draft, clone(target));
        });
      }
      setDefaultsVersion((v) => v + 1);
      if (!opts.keepErrors) setErrors((draft) => { for (const key of Object.keys(draft)) delete draft[key]; });
      setSubmitted(false);
      notify();
    },

    resetField(name) {
      setValues((draft) => { setPath(draft, name, clone(getPath(defaults, name))); });
      setErrors((draft) => { delete draft[name]; });
      notify(name);
    },

    setError(name, error) {
      setErrors((draft) => { draft[name] = { type: error?.type ?? "manual", message: error?.message }; });
    },

    clearErrors(name) {
      const names = name == null ? null : Array.isArray(name) ? name : [name];
      setErrors((draft) => {
        for (const key of names ?? Object.keys(draft)) delete draft[key];
      });
    },

    getFieldState(name) {
      const error = errors[name];
      return { error, invalid: !!error, isDirty: isFieldDirty(name) };
    },

    trigger(name) {
      const names = name == null ? undefined : Array.isArray(name) ? name : [name];
      return validate(names);
    },

    handleSubmit(onValid, onInvalid) {
      return async (event?: Event) => {
        event?.preventDefault?.();
        setSubmitting(true);
        try {
          const valid = await validate();
          setSubmitted(true);
          if (valid) await onValid(read());
          else await onInvalid?.({ ...currentErrors });
        } finally {
          setSubmitting(false);
        }
      };
    },

    register(name) {
      return {
        name,
        onChange: (event) => form.setValue(name, eventValue(event), { shouldDirty: true }),
        onBlur: () => {},
      };
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    formState: {
      get defaultValues() { defaultsVersion(); return defaults; },
      get errors() { return errors; },
      get isDirty() {
        defaultsVersion();
        deep(values); // tracks every value
        return !isEqual(current, defaults);
      },
      get dirtyFields() {
        defaultsVersion();
        const out: Record<string, boolean> = {};
        for (const key of new Set([...Object.keys(values), ...Object.keys(defaults)])) {
          if (!isEqual(snapshot(values[key]), defaults[key]) || !isEqual(current[key], defaults[key])) out[key] = true;
        }
        return out;
      },
      get isSubmitting() { return submitting(); },
      get isSubmitted() { return submitted(); },
      get isValid() { return !Object.values(errors).some(Boolean); },
    },

    get control() { return form; },
  };

  return form;
}

/** A resolver from a zod schema: each issue becomes its field's error (the first one wins). */
export function zodResolver<V extends FieldValues>(schema: { safeParseAsync(v: unknown): Promise<any> }): Resolver<V> {
  return async (values) => {
    const result = await schema.safeParseAsync(values);
    if (result.success) return { values: result.data, errors: {} };
    const errors: FieldErrors = {};
    for (const issue of result.error.issues) {
      const name = issue.path.join(".");
      if (name && !errors[name]) errors[name] = { type: issue.code, message: issue.message };
    }
    return { values, errors };
  };
}

