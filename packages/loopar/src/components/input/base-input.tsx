import { useState, useRef, useCallback, useMemo, useEffect, useReducer } from 'react';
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
import { ReadField, readsAsValue } from "./read-field";
import { ProtectedField } from "./protected-change";

const inputReducer = (state?, action?) => {
  switch (action.type) {
    case 'SET_DATA':
      return { ...state, data: action.payload };
    case 'SET_INVALID':
      return { ...state, isInvalid: action.payload };
    case 'SET_FIELD_VALUE':
      return { ...state, fieldValue: action.payload };
    case 'RESET':
      return { ...state, ...action.payload };
    default:
      return state;
  }
};

// Hook: every component that builds on a form field calls it (its name must
// start with `use` so the React Compiler and the hooks linter treat it as one —
// a plain name let the compiler memoize the call and skip its hooks on re-render).
export const useBaseInput = (props?): any => {
  const { 
    element, 
    data: propData, 
    onChange, 
    onChanged, 
    readOnly: propReadOnly, 
    withoutLabel, 
    render: propRender 
  } = props;
  
  const names: Record<string, any> = useMemo(
    () => element ? elementManage.elementName(element) : {}, 
    [element]
  );
  
  const parentHidden = useHidden();
  const { docRef, Document: ownerDocument } = useDocument();
  const { designerMode } = useDesigner();
  // Read-only record (server `actionView` sets Document.readOnly; a view's
  // `readOnly` option overrides it): fields show their value, nothing is editable.
  // A field flagged `readonly` (metadata, or set by the server for one record)
  // reads the same way inside an editable form.
  const { readOnly: readOnlyOption } = useViewOptions();
  // Computed fields (`formula`, `virtual`) are read-only too: their value is computed.
  const fieldReadOnly = [1, "1", true, "true"].includes(propData?.readonly)
    || propData?.write_policy === "display_only"
    || isComputedField(propData);
  const readMode = !designerMode && ((readOnlyOption ?? ownerDocument?.readOnly) === true || fieldReadOnly);
  
  const getInitialData = useCallback(() => {
    if (element) {
      const data: Record<string, any> = propData || {};
      //data.id ??= names.id || names.key;
      data.name ??= names.name || data.id;
      data.label ??= loopar.utils.Capitalize(
        data.name?.replaceAll("_", " ") || ""
      );
      return data;
    }
    return propData || {};
  }, [element, propData, names.id, names.key, names.name]);

  const initialState = {
    data: getInitialData(),
    isInvalid: false,
    fieldValue: undefined,
  };

  const [state, dispatch] = useReducer(inputReducer, initialState);
  
  const fieldRef = useRef(null);
  const prevData = useRef(null);
  const prevFieldValue = useRef(state.fieldValue);
  const debouncedOnChangeRef = useRef(null);

  useEffect(() => {
    if (!designerMode) return;

    const newData = getInitialData();
    if (!isEqual(prevData.current, newData)) {
      prevData.current = newData;
      dispatch({ type: 'SET_DATA', payload: newData });
    }
  }, [propData, designerMode, getInitialData]);

  useEffect(() => {
    if (!docRef) return;
    
    const fieldName = state.data.name;
    if (fieldName) {
      docRef.fields?.registerRef(fieldName, state.data);
      return () => {
        docRef.fields?.unregisterRef(fieldName);
      };
    }
  }, [docRef, state.data]);

  const extractValue = useCallback((event?) => {
    if (event && typeof event === "object") {
      return event.target.files || event.target.value;
    }
    return event;
  }, []);

  const validate = useCallback(() => {
    if (state.data.hidden || parentHidden) {
      return { valid: true };
    }
    
    if (!fieldRef.current) {
      return { valid: true };
    }
    
    try {
      // `required` may change at runtime (required_on, setFieldDf): read it live.
      const validation = dataInterface(
        { element, data: { ...state.data, required: propData?.required ?? state.data.required } },
        fieldRef.current.value
      ).validate();
      
      if (validation.valid !== !state.isInvalid) {
        dispatch({ 
          type: 'SET_INVALID', 
          payload: !validation.valid 
        });
      }
      
      return validation;
    } catch (error) {
      console.error("Validation error:", error);
      return { valid: true };
    }
  }, [element, state.data, state.isInvalid, parentHidden, propData?.required]);

  useEffect(() => {
    debouncedOnChangeRef.current = debounce((event) => {
      onChange?.(event);
      onChanged?.(event);
    }, 10);

    return () => {
      if (debouncedOnChangeRef.current) {
        debouncedOnChangeRef.current.cancel();
      }
    };
  }, [onChange, onChanged]);

  useEffect(() => {
    if (designerMode || state.fieldValue === undefined) {
      if (!onChange) return;
    }
    
    const event = { target: { value: state.fieldValue } };
    
    if (!state.data.hidden && !parentHidden) {
      validate();
    }

    queueMicrotask(() => {
      debouncedOnChangeRef.current?.(event);
    });
  }, [
    state.fieldValue, 
    designerMode, 
    state.data.hidden, 
    parentHidden, 
    validate,
    onChange
  ]);

  // Every change counts: there used to be an "updating" flag, set until the
  // next frame, that dropped any change arriving in between — fast typing, or
  // an editor reporting twice in a frame, lost text.
  const handleInputChange = useCallback((event?) => {
    if (designerMode) return;

    const newValue = extractValue(event);

    if (!isEqual(prevFieldValue.current, newValue)) {
      dispatch({ type: 'SET_FIELD_VALUE', payload: newValue });
      prevFieldValue.current = newValue;
    }
  }, [designerMode, extractValue]);

  const readOnly = propReadOnly || state.data.readOnly;
  const hasLabel = () => withoutLabel !== true;

  const renderInput = useCallback((input?, className = "") => {
    const fieldName = state.data.name || state.node || state.data.id || "";
    const isDisabled = !!state.data.disabled;
    
    const fieldProps = {
      name: fieldName,
      disabled: props.disabled,
      control: props.control,
      defaultValue: props.defaultValue,
      rules: props.rules
    };
    
    return (
      <FormField
        {...fieldProps}
        render={({ field }: Record<string, any>) => {
          if (fieldRef.current !== field) {
            fieldRef.current = field;
          }
          // A plain function, not a hook: this render callback runs inline in
          // FormField under the designer and inside the form's Controller
          // otherwise — a hook here changes FormField's hook count when the
          // mode flips ("Rendered fewer hooks than expected").
          const combinedOnChange = (e?) => {
            if (isDisabled) return;
            
            const newValue = extractValue(e);
            
            if (isEqual(prevFieldValue.current, newValue)) return;
            
            if (field.onChange) {
              field.onChange(e);
            }
            
            handleInputChange(e);
          };

          const elementName = typeof element === "string" ? element : element?.element;
          // write_policy "protected": shown read-only, changed only through the
          // verified dialog (the server pins `protected_change` on the field).
          const withChange = (node?) => (!designerMode && [1, "1", true].includes(state.data.protected_change))
            ? (
              <ProtectedField
                entity={ownerDocument?.Entity?.name}
                name={ownerDocument?.name}
                field={state.data.name}
                label={state.data.label}
                element={elementName}
              >
                {node}
              </ProtectedField>
            )
            : node;

          if (readMode && readsAsValue(elementName, state.data)) {
            return withChange(
              <ReadField
                element={elementName}
                data={state.data}
                value={field.value}
                el={props}
                withoutLabel={withoutLabel === true || props.dontHaveLabel === true}
              />
            );
          }

          return withChange(
            <FormItem
              required={!readMode && [1, "1", true, "true"].includes(propData?.required ?? state.data.required)}
              className={cn("flex flex-col rounded shadow-sm", readMode && "pointer-events-none", className)}
              aria-readonly={readMode || undefined}
            >
              {input({ 
                ...field, 
                onChange: combinedOnChange, 
                isInvalid: state.isInvalid,
                ref: fieldRef 
              }, state.data)}
              <FormMessage>
                {field.message || (state.isInvalid && field.invalidMessage)}
              </FormMessage>
            </FormItem>
          );
        }}
      />
    );
  }, [
    props.control, 
    props.disabled, 
    props.defaultValue, 
    props.rules, 
    state.data,
    state.isInvalid,
    handleInputChange, 
    extractValue,
    readMode,
    element,
    withoutLabel,
    designerMode,
    ownerDocument,
  ]);

  if (propRender) {
    return renderInput(propRender);
  }

  return { 
    renderInput, 
    validate, 
    readOnly, 
    hasLabel, 
    data: state.data 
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
        on_duplicate: {
          element: SELECT,
          data: {
            label: "When duplicating",
            options: ["copy", "skip"],
            description: "What a duplicate of the record does with this field. Empty: copied, unless the field is hidden, read-only or unique. copy: always copied (e.g. a hidden field the form fills). skip: starts at its default (e.g. a status). Passwords, private files and fields the user can't write are never copied.",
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