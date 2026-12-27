// @ts-ignore — shared JS module
import { __ } from "@global/i18n";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  useForm,
  useWatch,
  type UseFormReturn,
  type FieldValues,
} from "react-hook-form";
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useCallback,
  useRef,
  useState,
} from "react";
import { dataInterface } from "@global/element-definition";
import { useFormulas } from "@@tools/use-formulas";
import { compileFormula, computeFormulas, fetchIfEmptyFields, formulaFields } from "@global/formula";
import { useFormDraft } from "@@tools/version/use-form-draft";
import { loopar } from "loopar";
import * as z from "zod";

import { Form } from "@cn/components/ui/form";
import { BaseFormContext, FormValuesContext, FormValuesSourceContext, createFormValuesSource, type LooparFormDocRef, type LooparBaseFormContext } from "@form-context";

/** Globals defined at runtime (e.g. `element-definition.js`). */
declare function fieldIsWritable(field: unknown): boolean | undefined;
declare function ELEMENT_DEFINITION(
  element: unknown,
  or?: unknown | null,
): { element: string };
declare const FORM_TABLE: string;

export interface FormFieldData {
  id?: string;
  name: string;
  type?: string;
  format?: string;
  label?: string;
  description?: string;
  placeholder?: string;
  required?: boolean;
  value?: unknown;
  hidden?: number | boolean;
}

/** Form structure node (document / designer). */
export interface FormStructureElement {
  element: string;
  hidden?: boolean;
  data: FormFieldData;
  readOnly?: boolean;
  designer?: boolean;
  droppable?: boolean;
  fieldDesigner?: boolean;
  docRef?: unknown;
  meta?: Record<string, unknown>;
  ref?: () => void;
  elements?: FormStructureElement[];
}

type MappedFormField = {
  data: FormFieldData;
  def: { element: string };
  element?: string;
  value?: unknown;
};


/** API exposed on `formRef` after `FormProvider` mounts. */
export type LooparFormImperativeApi = {
  trigger: UseFormReturn<FieldValues>["trigger"];
  getValues: UseFormReturn<FieldValues>["getValues"];
  /** The form's values if validation passed and `onSubmit` ran; `false` if there were errors. */
  submit: () => Promise<FieldValues | false>;
  /** react-hook-form reset passthrough: no args → back to defaultValues. */
  reset: UseFormReturn<FieldValues>["reset"];
  /** Blank every writable field declared in STRUCTURE (explicit empty values). */
  clear: () => void;
  form: UseFormReturn<FieldValues>;
};


/**
 * `values` with the computed fields it lacks. Not the ones that read a linked
 * record (the server answers those) nor the ones that only fill an empty field.
 */
const withComputed = (values: FieldValues | undefined, STRUCTURE: FormStructureElement[] | undefined): FieldValues | undefined => {
  const optional = new Set(fetchIfEmptyFields(STRUCTURE));
  const formulas = Object.fromEntries(Object.entries(formulaFields(STRUCTURE)).filter(([name, formula]) => {
    const compiled = compileFormula(formula);
    return !optional.has(name) && !compiled.error && !compiled.refs.length;
  }));
  if (!Object.keys(formulas).length) return values;
  const missing = Object.entries(computeFormulas(formulas, values ?? {})).filter(([name]) => [undefined, null, ""].includes(values?.[name]));
  return missing.length ? { ...values, ...Object.fromEntries(missing) } : values;
};

const FILE_ELEMENTS = new Set<string>([IMAGE_INPUT, FILE_INPUT]);

/**
 * Explicit blank value per writable field. Used by `clear()`: resetting with
 * an explicit map beats `reset()` alone, because fields missing from
 * defaultValues would otherwise keep their last rendered value.
 */
const buildEmptyValues = (
  STRUCTURE: FormStructureElement[] | undefined,
): FieldValues => {
  const acc: FieldValues = {};

  for (const el of STRUCTURE ?? []) {
    const name = el.data?.name;

    if (typeof name === "string" && name && fieldIsWritable(el)) {
      acc[name] = el.element === FORM_TABLE || FILE_ELEMENTS.has(el.element) ? [] : "";
    }

    if (el.elements?.length) {
      Object.assign(acc, buildEmptyValues(el.elements));
    }
  }

  return acc;
};

/** Human-readable label for validation messages: `data.label`, or the
 * field name Capitalized ("first_name" → "First name"). */
const fieldLabel = (data: FormFieldData): string => {
  if (data?.label) return __(String(data.label));
  const name = String(data?.name || "").replaceAll("_", " ").trim();
  return __(name ? name.charAt(0).toUpperCase() + name.slice(1) : "This field");
};

const asString = (v: unknown): string => {
  if (v === undefined || v === null) return "";
  if (typeof v === "string") return v;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return String(v);
};

/**
 * File fields are stored serialized: the record brings them as a JSON string
 * ('[{"name":...}]', sometimes double-encoded) or a bare URL/path. The UI maps
 * them through fileManager, but zod sees the raw value — normalize it to the
 * array shape the schema expects.
 */
const asFileList = (v: unknown): unknown => {
  let parsed = v;
  for (let i = 0; i < 3 && typeof parsed === "string"; i++) {
    const str = parsed.trim();
    if (!str) return [];
    try {
      parsed = JSON.parse(str);
    } catch {
      return [{ name: str, src: str }];
    }
  }
  if (parsed === undefined || parsed === null || parsed === "") return [];
  if (Array.isArray(parsed)) return parsed;
  if (typeof parsed === "object") return [parsed];
  return [{ name: String(parsed), src: String(parsed) }];
};

// Bounded pattern (no nested quantifiers → no ReDoS); format details are
// re-checked by dataInterface/server anyway.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** zod schema for a plain writable field, with human-readable messages. */
const stringField = (data: FormFieldData): z.ZodTypeAny => {
  const label = fieldLabel(data);

  let schema = z.string().trim();
  if (data.required) schema = schema.min(1, __("{0} is required", [label]));

  const withFormat =
    (data.format || "").toLowerCase() === "email"
      ? schema.refine((v) => v === "" || EMAIL_RE.test(v), {
          message: __("{0} must be a valid email address", [label]),
        })
      : schema;

  return z.preprocess(asString, withFormat);
};

const isHiddenField = (el: FormStructureElement): boolean =>
  [1, "1", true, "true"].includes(el.data?.hidden as never) ||
  [1, "1", true, "true"].includes(el.hidden as never);

const buildFormFields = (
  STRUCTURE: FormStructureElement[] | undefined,
): Record<string, z.ZodTypeAny> => {
  const acc: Record<string, z.ZodTypeAny> = {};

  for (const el of STRUCTURE ?? []) {
    const { data } = el;
    const name = data?.name;

    if (typeof name === "string" && name && fieldIsWritable(el) && isHiddenField(el)) {
      // Not shown, nothing to validate, but its value is part of the form
      // (e.g. the reset token of the password form): the schema strips keys
      // it doesn't know, so it is declared as is.
      if (el.element !== FORM_TABLE && !FILE_ELEMENTS.has(el.element)) acc[name] = z.any().optional();
    } else if (typeof name === "string" && name && fieldIsWritable(el)) {
      if (el.element === FORM_TABLE) {
        // FORM_TABLE is handled outside the zod schema.
      } else if (FILE_ELEMENTS.has(el.element)) {
        acc[name] = z.preprocess(
          asFileList,
          z.array(
            z.object({ rawFile: z.instanceof(File).optional() }).passthrough()
          ).optional(),
        );
      } else {
        acc[name] = stringField(data);
      }
    }

    if (el.elements?.length && !isHiddenField(el)) {
      Object.assign(acc, buildFormFields(el.elements));
    }
  }

  return acc;
};

/**
 * Where the formulas' references (`link.field`) are resolved when the form is
 * not a document's own: a child table row edited on its own resolves them
 * through the parent `entity` and its child `table` field.
 */
export type FormulaScope = { entity?: string | null; table?: string | null };

export type FormProviderProps = {
  children: React.ReactNode;
  values?: FieldValues;
  docRef?: LooparFormDocRef | null;
  formRef?: React.MutableRefObject<LooparFormImperativeApi | null> | null;
  STRUCTURE?: FormStructureElement[];
  onChange?: (values: FieldValues | undefined) => void;
  formulaScope?: FormulaScope | null;
};

export const FormProvider = ({
  children,
  values,
  docRef,
  formRef,
  STRUCTURE,
  onChange,
  formulaScope,
}: FormProviderProps) => {
  const FormSchema = useMemo(
    () => z.object(buildFormFields(STRUCTURE)),
    [STRUCTURE],
  );

  // A new record has no computed values yet: they are worked out before the
  // first render, on the server too. Left to useFormulas (after mounting), the
  // page would come with them empty and the browser would find them filled.
  const [initialValues] = useState(() => withComputed(values, STRUCTURE));

  const form = useForm<FieldValues>({
    defaultValues: initialValues,
    resolver: zodResolver(FormSchema),
  });

  // The values as a store (see FormValuesSourceContext), kept by
  // FormValuesWatcher below: the provider does not render with every
  // keystroke, so neither does the whole form under it.
  const [valuesSource] = useState(() => createFormValuesSource(form.getValues()));

  /**
   * Assigning `docRef.Form` is an intentional synchronous side-effect during render.
   * `BaseForm.componentDidMount()` calls `buildSettersAndGetters()`, which expects
   * `this.#Form` to already be set. Moving this to `useEffect` / `useLayoutEffect`
   * would mount the parent with `this.#Form === null` and break the setters.
   * The operation is idempotent (no re-renders triggered) and cheap — the setter
   * in `BaseForm` only stores the reference without cloning.
   */
  if (docRef) {
    docRef.Form = form;
    docRef.formFields = form.formState;
  }

  const mapStructureToFields = useCallback(
    (fields: FormStructureElement[]): MappedFormField[] =>
      fields.reduce<MappedFormField[]>((list, el) => {
        list.push({
          data: el.data,
          def: ELEMENT_DEFINITION(el.element),
        });
        if (el.elements?.length) {
          list.push(...mapStructureToFields(el.elements));
        }
        return list;
      }, []),
    [],
  );

  const validate = useCallback(() => {
    const fields = mapStructureToFields(STRUCTURE ?? []);
    const errors: { field: string; message: string }[] = [];

    for (const [key, value] of Object.entries(form.getValues())) {
      const field = fields.find((f) => f.data?.name === key);
      if (!field) continue;

      field.value = value;

      if ([FORM_TABLE].includes(field.def.element)) {
        continue;
      }
      field.element = field.def.element;
      const validator = dataInterface(field, value).validate();
      if (!validator.valid) {
        errors.push({
          field: field.data.name,
          message: validator.message,
        });
      }
    }

    if (errors.length > 0) {
      // Mirror each error onto its field so the inline <FormMessage> lights
      // up too (same behavior as BaseForm.validate), not just the dialog.
      errors.forEach((e) =>
        form.setError(e.field, { type: "validate", message: e.message }),
      );
      loopar.throw({
        type: "error",
        title: "Validation error",
        message: errors.map((e) => e.message).join("\n"),
      });
    }
  }, [STRUCTURE, form, mapStructureToFields]);

  const onSubmit = useCallback(
    (submitted: FieldValues) => {
      validate();
      docRef?.save?.(submitted);
    },
    [docRef, validate],
  );

  const clear = useCallback(() => {
    form.reset(buildEmptyValues(STRUCTURE), { keepDefaultValues: true });
  }, [form, STRUCTURE]);

  useEffect(() => {
    if (!formRef) return;
    formRef.current = {
      trigger: form.trigger.bind(form),
      getValues: form.getValues.bind(form),
      submit: () =>
        new Promise<FieldValues | false>((resolve) => {
          void form.handleSubmit(
            (vals) => {
              try {
                onSubmit(vals);
                resolve(vals);
              } catch (e) {
                resolve(false);
              }
            },
            () => {
              resolve(false);
            },
          )();
        }),
      reset: form.reset.bind(form),
      clear,
      form,
    };
    return () => {
      formRef.current = null;
    };
  }, [formRef, form, onSubmit, clear]);

  // Stable while the form lives: its readers (every field) do not render with
  // the keystrokes of the others. `values` and `formState` read the current
  // ones; a component that must render when values change uses
  // useFormValues() / useFormValuesOf() instead.
  const contextValue = useMemo<LooparBaseFormContext>(() => {
    const ctx = { ...form, docRef: docRef ?? undefined } as LooparBaseFormContext;
    Object.defineProperty(ctx, "values", { get: () => valuesSource.get(), enumerable: true });
    Object.defineProperty(ctx, "formState", { get: () => form.formState, enumerable: true });
    return ctx;
  }, [form, docRef, valuesSource]);

  // The callback is read through a ref: callers pass it inline.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // The form's subtree is kept while its inputs are the same. The provider
  // renders when the form's state changes (dirty, errors, submitting): a new
  // react-hook-form context then rendered every field's label, control and
  // message. They follow their own field's state (useFormField subscribes
  // with useFormState), so they need not render with the provider.
  const formTree = useMemo(() => (
    <Form {...form}>
      <FormValuesWatcher
        form={form}
        docRef={docRef}
        STRUCTURE={STRUCTURE}
        formulaScope={formulaScope}
        onChangeRef={onChangeRef}
        valuesSource={valuesSource}
      >
        {children}
      </FormValuesWatcher>
    </Form>
  ), [form, docRef, STRUCTURE, formulaScope, valuesSource, children]);

  return (
    <BaseFormContext.Provider value={contextValue}>
      <FormValuesSourceContext.Provider value={valuesSource}>
        {formTree}
      </FormValuesSourceContext.Provider>
    </BaseFormContext.Provider>
  );
};

/**
 * What follows the values: this component renders with every change, its
 * children (the form) do not — they are the same element each time. It feeds
 * the values store and FormValuesContext, runs the formulas and the draft
 * autosave, and calls `onChange`.
 */
function FormValuesWatcher({ form, docRef, STRUCTURE, formulaScope, onChangeRef, valuesSource, children }: Record<string, any>) {
  const watchedValues = useWatch({ control: form.control });
  useLayoutEffect(() => { valuesSource.set(watchedValues); }, [valuesSource, watchedValues]);

  // Called when the values change, not when the callback does: callers pass
  // it inline (a new function every render), and a call with unchanged values
  // would hand back stale ones over what was set meanwhile.
  useEffect(() => {
    onChangeRef.current?.(watchedValues);
  }, [watchedValues]);

  // References of formulas (`link.field`) are resolved through the form's entity
  // (or the scope given for a form that is not a document's own).
  const formulaEntity = formulaScope?.entity
    ?? (docRef as { Document?: { Entity?: { name?: string } } } | null | undefined)?.Document?.Entity?.name
    ?? null;
  useFormulas(form, STRUCTURE, watchedValues, { entity: formulaEntity, table: formulaScope?.table ?? null });

  // Unsaved work survives reloads (new deploy, crash, closed tab): autosaved
  // per user + document and offered back on the next mount.
  useFormDraft({ form, docRef, STRUCTURE, watchedValues });

  return <FormValuesContext.Provider value={watchedValues}>{children}</FormValuesContext.Provider>;
}


export type FormWrapperProps = {
  __DATA__?: FieldValues;
  docRef?: LooparFormDocRef | null;
  children: React.ReactNode;
  formRef?: React.MutableRefObject<LooparFormImperativeApi | null> | null;
  STRUCTURE?: FormStructureElement[];
  onChange?: (values: FieldValues | undefined) => void;
  formulaScope?: FormulaScope | null;
};

export function FormWrapper({
  __DATA__,
  docRef,
  children,
  formRef,
  STRUCTURE,
  onChange,
  formulaScope,
}: FormWrapperProps) {
  return (
    <FormProvider
      values={__DATA__}
      docRef={docRef}
      formRef={formRef}
      STRUCTURE={STRUCTURE}
      onChange={onChange}
      formulaScope={formulaScope}
    >
      {children}
    </FormProvider>
  );
}
