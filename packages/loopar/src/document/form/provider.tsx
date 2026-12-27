import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { FormWrapper } from "@form-provider";
import { RecordTranslations } from "../../components/translation/record-translations";
import { FormContext } from "./form-context";

/** Form middleware: react-hook-form (FormWrapper) + the controller's form API for `useForm()`. */

const FORM_API = [
  "getValue", "setValue", "setError", "getFormValues", "getField",
  "save", "send", "validate", "hasChanges", "checkChanges", "onFormEvent",
];

/** Loose equality for form values: "1" vs 1, null vs "", arrays/objects by content. */
const sameValue = (a?, b?) => {
  const norm = (v?) => (v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  return norm(a) === norm(b);
};

/**
 * A soft refresh (`{ refresh: 'soft' }` after an action) brings new server
 * values in `ctrl.Document.data`, but react-hook-form only reads its
 * defaultValues on mount. Re-base the form on the new data so fields the
 * server changed (status, reports...) show at once, and keep the fields the
 * user edited and has not saved yet. Returns a version that changes after
 * each re-base: what read the old values while rendering (the entity's form
 * component, its actions) renders again with the new ones.
 */
function useServerSync(ctrl?, Document = ctrl.Document) {
  const data = Document.data;
  const appliedRef = useRef(data);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (data === appliedRef.current) return;
    const previous = appliedRef.current || {};
    appliedRef.current = data;
    const form = ctrl.Form;
    if (!form || !data) return;

    // Unsaved edits: what react-hook-form marks dirty (tracked on every change),
    // except what was changed and put back, in another form of the same value.
    const current = form.getValues();
    const edited = Object.keys(current).filter((k) => form.getFieldState(k).isDirty && !sameValue(current[k], previous[k]));

    form.reset({ ...(form.formState.defaultValues || {}), ...data });
    for (const k of edited) {
      if (!sameValue(current[k], data[k])) form.setValue(k, current[k], { shouldDirty: true });
    }
    setVersion((v) => v + 1);
  }, [data, ctrl]);
  return version;
}

export function FormProvider({ ctrl, Document = ctrl.Document, schema = true, children }: Record<string, any>) {
  const version = useServerSync(ctrl, Document);

  const api = useMemo(() => {
    const bound: Record<string, any> = {};
    for (const name of FORM_API) bound[name] = ctrl[name].bind(ctrl);
    return {
      ...bound,
      ctrl,
      get form() { return ctrl.Form; },   // react-hook-form instance (set by FormWrapper)
      version,                            // changes after a server re-base (useServerSync)
    };
  }, [ctrl, version]);

  return (
    <FormContext.Provider value={api}>
      <FormWrapper
        __DATA__={ctrl.Document.data}
        STRUCTURE={schema ? ctrl.__STRUCTURE__ : undefined}
        docRef={ctrl}
      >
        {/* Fields mount again after a server re-base: they read the new values (the form keeps unsaved edits). */}
        <Fragment key={version}>
          {/* Translate icons on translatable fields (record forms only). */}
          {["create", "update"].includes(ctrl.Document?.meta?.action)
            ? <RecordTranslations entity={ctrl.Document?.Entity}>{children}</RecordTranslations>
            : children}
        </Fragment>
      </FormWrapper>
    </FormContext.Provider>
  );
}
