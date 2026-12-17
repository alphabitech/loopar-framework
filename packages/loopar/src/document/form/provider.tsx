import { createEffect, createSignal, For, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { FormWrapper } from "@form-provider";
import { RecordTranslations } from "../../components/translation/record-translations";
import { FormContext } from "./form-context";

/** Form middleware: the form engine (FormWrapper) + the controller's form API for `useForm()`. */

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
 * values in `ctrl.Document.data`. Re-base the form on the new data so fields
 * the server changed (status, reports...) show at once, and keep the fields
 * the user edited and has not saved yet. Returns a version that changes after
 * each re-base: what read the old values when it rendered (the entity's form
 * component, its actions) renders again with the new ones.
 */
function useServerSync(ctrl: any, Document: () => any) {
  let applied = untrack(() => Document()?.data);
  const [version, setVersion] = createSignal(0);

  createEffect(
    () => Document()?.data,
    (data) => {
      if (data === applied) return;
      applied = data;
      const form = ctrl.Form;
      if (!form || !data) return;

      // Unsaved edits: what the form marks dirty.
      const current = form.getValues();
      const edited = Object.keys(current).filter((k) => form.getFieldState(k).isDirty);

      form.reset({ ...(form.formState.defaultValues || {}), ...data });
      for (const k of edited) {
        if (!sameValue(current[k], data[k])) form.setValue(k, current[k], { shouldDirty: true });
      }
      setVersion((v) => v + 1);
    },
  );
  return version;
}

export function FormProvider(props: { ctrl: any; Document?: any; schema?: boolean; children?: JSX.Element }) {
  // The document's controller: one per mount.
  const ctrl = untrack(() => props.ctrl);
  const version = useServerSync(ctrl, () => props.Document ?? ctrl.Document);

  const bound: Record<string, any> = {};
  for (const name of FORM_API) bound[name] = ctrl[name].bind(ctrl);
  const api = {
    ...bound,
    ctrl,
    get form() { return ctrl.Form; },     // the form engine (set by FormWrapper)
    get version() { return version(); },  // changes after a server re-base (useServerSync)
  };

  // Read once per mount (the For below remounts the fields after a re-base).
  const content = () => (["create", "update"].includes(untrack(() => ctrl.Document?.meta?.action))
    // Translate icons on translatable fields (record forms only).
    ? <RecordTranslations entity={ctrl.Document?.Entity}>{props.children}</RecordTranslations>
    : props.children);

  return (
    <FormContext value={api}>
      <FormWrapper
        __DATA__={ctrl.Document.data}
        STRUCTURE={props.schema !== false ? ctrl.__STRUCTURE__ : undefined}
        docRef={ctrl}
      >
        {/* Fields mount again after a server re-base: they read the new values (the form keeps unsaved edits). */}
        <For each={[version()]}>{() => content()}</For>
      </FormWrapper>
    </FormContext>
  );
}
