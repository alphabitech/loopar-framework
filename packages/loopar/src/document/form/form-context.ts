import { createContext, useContext, useEffect, useRef } from "react";

/**
 * Leaf module (imports nothing from the app) so the context keeps its identity
 * when the provider or an importer re-runs under HMR.
 */

export const FormContext = createContext<any>(null);

export function useForm() {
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
