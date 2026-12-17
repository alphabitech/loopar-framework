import { createSignal, onCleanup, onSettled, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { dataInterface } from "@global/element-definition";
import { isComputedField } from "@global/formula";
import { FormItem, FormMessage } from "@cn/components/ui/form";
import { FormField } from "./form-field";
import { cn } from "@cn/lib/utils";
import elementManage from "@@tools/element-manage";
import loopar from "loopar";
import { useHidden } from "@context/hidden-context";
import { useDesigner } from "@context/designer-context";
import { isEqual } from 'es-toolkit/predicate';
import { debounce } from 'es-toolkit/function';
import { useDocument, useViewOptions } from "@loopar/document";
import { eventValue } from "@@tools/form/create-form";
import { ReadField, readsAsValue } from "./read-field";
import { ProtectedField } from "./protected-change";

const truthy = (v: unknown) => [1, "1", true, "true"].includes(v as never);

/**
 * What an input's render gets: the field's live value (a getter), its change
 * handlers (`onChange` and `onInput` are the same: text inputs report on
 * input, the rest on change), `isInvalid` (UI state for styling) and `ref`.
 */
export type InputField = {
  readonly name: string;
  readonly value: any;
  readonly isInvalid: boolean;
  readonly error?: { message?: string };
  onChange: (event: any) => void;
  onInput: (event: any) => void;
  onBlur: () => void;
  ref: (el: any) => void;
};

/**
 * Every input builds on this: its metadata (`data`, read once — the designer
 * remounts an element when its metadata changes), validation, read-only mode,
 * and `renderInput(render)`, which binds the input to its form field.
 */
export const useBaseInput = (props?): any => {
  // The element's metadata is read once: the designer remounts an element when it changes.
  const element = untrack(() => props.element);
  const names: Record<string, any> = element ? elementManage.elementName(element) : {};

  const hiddenContext = useHidden();
  // The context holds a flag, or an accessor of one.
  const parentHidden = hiddenContext;
  const document = useDocument();
  const designer = useDesigner();
  const viewOptions = useViewOptions();
  const docRef = () => document?.docRef;
  const ownerDocument = () => document?.Document;
  const designerMode = () => !!designer?.designerMode;

  const data: Record<string, any> = untrack(() => {
    const d: Record<string, any> = props.data || {};
    if (element) {
      d.name ??= names.name || d.id;
      d.label ??= loopar.utils.Capitalize(d.name?.replaceAll("_", " ") || "");
    }
    return d;
  });

  // Read-only record (server `actionView` sets Document.readOnly; a view's
  // `readOnly` option overrides it): fields show their value, nothing is editable.
  // A field flagged `readonly` (metadata, or set by the server for one record)
  // reads the same way inside an editable form. Computed fields (`formula`,
  // `virtual`) too: their value is computed.
  const fieldReadOnly = () => truthy(props.data?.readonly)
    || props.data?.write_policy === "display_only"
    || isComputedField(props.data);
  const readMode = () => !designerMode() && ((viewOptions.readOnly ?? ownerDocument()?.readOnly) === true || fieldReadOnly());
  const required = () => truthy(props.data?.required ?? data.required);

  const [isInvalid, setInvalid] = createSignal(false);
  let field: { value: any } | null = null;
  let prevValue: unknown = undefined;

  onSettled(() => {
    const fieldName = data.name;
    const ref = docRef();
    if (!ref || !fieldName) return;
    ref.fields?.registerRef(fieldName, data);
    return () => ref.fields?.unregisterRef(fieldName);
  });

  const validate = () => {
    if (data.hidden || parentHidden()) return { valid: true };
    if (!field) return { valid: true };
    try {
      // `required` may change at runtime (required_on, setFieldDf): read it live.
      const validation = dataInterface(
        { element, data: { ...data, required: props.data?.required ?? data.required } },
        field.value,
      ).validate();
      setInvalid(!validation.valid);
      return validation;
    } catch (error) {
      console.error("Validation error:", error);
      return { valid: true };
    }
  };

  // The element's own listeners (a form's onChange, events), after the value landed.
  const notify = debounce((event) => {
    props.onChange?.(event);
    props.onChanged?.(event);
  }, 10);
  onCleanup(() => notify.cancel());

  const renderInput = (input: (field: InputField, data: Record<string, any>) => JSX.Element, className = "") => {
    const fieldName = data.name || data.id || "";
    const elementName = typeof element === "string" ? element : element?.element;

    return (
      <FormField
        name={fieldName}
        dontHaveForm={props.dontHaveForm}
        value={props.value}
        render={({ field: bound, fieldState }) => {
          field = bound;

          const onChange = (event?) => {
            if (data.disabled || designerMode()) return;
            const value = eventValue(event);
            if (isEqual(prevValue, value)) return;
            prevValue = value;
            bound.onChange(value);
            if (!data.hidden && !parentHidden()) validate();
            notify({ target: { value } });
          };

          const api: InputField = {
            get name() { return fieldName; },
            get value() { return bound.value; },
            get isInvalid() { return isInvalid() || !!fieldState?.invalid; },
            get error() { return fieldState?.error; },
            onChange,
            onInput: onChange,
            onBlur: bound.onBlur,
            ref: () => {},
          };

          // write_policy "protected": shown read-only, changed only through the
          // verified dialog (the server pins `protected_change` on the field).
          const withChange = (node: () => JSX.Element) => (!designerMode() && truthy(data.protected_change))
            ? (
              <ProtectedField
                entity={ownerDocument()?.Entity?.name}
                name={ownerDocument()?.name}
                field={data.name}
                label={data.label}
                element={elementName}
              >
                {node()}
              </ProtectedField>
            )
            : node();

          return (
            <>{readMode() && readsAsValue(elementName, data)
              ? withChange(() => (
                <ReadField
                  element={elementName}
                  data={data}
                  value={bound.value}
                  el={props}
                  withoutLabel={props.withoutLabel === true || props.dontHaveLabel === true}
                />
              ))
              : withChange(() => (
                <FormItem
                  required={!readMode() && required()}
                  class={cn("flex flex-col rounded shadow-sm", readMode() && "pointer-events-none", className)}
                  aria-readonly={readMode() ? "true" : undefined}
                >
                  {input(api, data)}
                  <FormMessage>{api.error?.message || (isInvalid() ? (bound as any).invalidMessage : undefined)}</FormMessage>
                </FormItem>
              ))}</>
          );
        }}
      />
    );
  };

  const render = untrack(() => props.render);
  if (render) return renderInput(render);

  return {
    renderInput,
    validate,
    get readOnly() { return props.readOnly || data.readOnly; },
    hasLabel: () => props.withoutLabel !== true,
    data,
  };
};

// Component form, for `<BaseInput render={(field, data) => ...} />`.
const BaseInput = (props?): any => useBaseInput(props);

BaseInput.metaFields = () => {
  return [[
    {
      group: "form",
      elements: {
        id: { element: INPUT },
        label: { element: INPUT },
        name: { element: INPUT },
        description: { element: TEXTAREA },
        placeholder: { element: TEXTAREA },
        required: { element: SWITCH },
        required_on: {
          element: TEXTAREA,
          data: {
            label: "Required when",
            rows: 2,
            description: "Condition that makes the field required, same syntax as Display Condition. E.g. contact_method = 'Phone'.",
          },
        },
        unique: { element: SWITCH },
        write_policy: {
          element: SELECT,
          data: {
            label: "Write policy",
            options: ["editable", "display_only", "create_only", "readonly", "protected", "system"],
            description: "editable: any user allowed to save the record. display_only: shown read-only, but view code may fill it (values computed in the browser). create_only: only when created. readonly: never from a form (server code only). protected: only through the verified \"Change\" dialog (password re-check) — e.g. email, password. system: never from a form nor the dialog (2FA secrets, tokens). All but display_only are enforced on the server.",
          }
        },
        write_roles: {
          element: INPUT,
          data: {
            label: "Write roles",
            description: "Optional, comma separated: only these roles (and the Administrator) may write the field. Enforced on the server.",
          }
        },
        allow_on_submit: {
          element: SWITCH,
          data: {
            label: "Editable after submit",
            description: "Submittable entities: the field can still change once the record is submitted (notes, payment status…). Every other field is locked. Enforced on the server.",
          }
        },
        in_list_view: { element: SWITCH },
        list_order: {
          element: INPUT,
          data: {
            label: "List order",
            format: "int",
            description: "Position of the column in the list view: 1 is the first column, the one that opens the record. Columns without a position follow in the order of the form.",
          }
        },
        print_hide: { element: SWITCH },
        searchable: { element: SWITCH },
        translatable: {
          element: SWITCH,
          data: {
            label: "Translatable",
            description: "Text fields: the record keeps a value per website language (edited in its Translations section)."
          }
        },
        internal: {
          element: SWITCH,
          data: {
            contexts: ["Contact Form Builder"],
            label: "Internal",
            description: "Contact form entities only: staff-only field, never shown on the public form or accepted from it."
          }
        },
        required_on_website: {
          element: SWITCH,
          data: {
            contexts: ["Contact Form Builder"],
            label: "Required on website",
            description: "Contact form entities only: the visitor must fill it (a checkbox must be checked, e.g. a consent); staff may leave it empty in the desk."
          }
        }
      },
    },
  ]];
};

export default BaseInput;