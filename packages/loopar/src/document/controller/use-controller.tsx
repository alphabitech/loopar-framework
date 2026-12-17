import { onSettled } from "solid-js";
import { DocumentController } from "./document-controller";

/**
 * One controller instance per mount, wired to the component: `props` is
 * the component's own props (live: reading a field tracks it). `overrides`
 * (static controller options: `controller`, `notRequireChanges`,
 * `getFormValues`, `save`...) are assigned once and shadow class methods.
 */
export function useController(Controller?, props?, overrides?) {
  const ctrl = Object.assign(new Controller({ get props() { return props; } }), overrides);

  onSettled(() => {
    ctrl.mount();
    return () => ctrl.unmount();
  });

  return ctrl;
}

export const useDocumentController = (props?, overrides?) => useController(DocumentController, props, overrides);
