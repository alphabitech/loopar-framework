import { createEffect, onSettled } from "solid-js";
import { useDocument } from "./document-context";
import { useViewOptionsPatch } from "./view-options-context";
import type { EntityDefinition } from "@global/definition-values";
import type { FormField } from "../form/form-context";

/**
 * Runtime extensions from inside a view (they patch the view options) while
 * the view is mounted. A view's body runs once, so the maps given here are
 * registered once; their functions run when called, reading whatever they
 * read then. Static extensions belong in layout props or `export const config`.
 */

/** Removes `names` from `options[group]`. */
const without = (group?, names?) => (prev) => {
  const next = { ...(prev[group] || {}) };
  for (const key of names) delete next[key];
  return { ...prev, [group]: next };
};

/** AppBar actions (`{ name: descriptor }`, see chrome/toolbar.tsx) while the caller is mounted. */
export function useActions(actions?: Record<string, any>) {
  const patch = useViewOptionsPatch();
  const names = Object.keys(actions || {});
  if (!names.length) return;

  onSettled(() => {
    // Resolved when the AppBar reads them: a function descriptor is called then.
    const live = Object.fromEntries(names.map((name) => [name, () => {
      const a = actions[name];
      return typeof a === "function" ? a() : a;
    }]));
    patch({ actions: live });
    return () => patch(without("actions", names));
  });
}

/** Named handlers callable from JSON buttons (`data.action`). */
export function useHandlers(handlers?: Record<string, (...args: any[]) => unknown>) {
  const patch = useViewOptionsPatch();
  const names = Object.keys(handlers || {});
  if (!names.length) return;

  onSettled(() => {
    patch({ handlers: Object.fromEntries(names.map((name) => [name, (...args) => handlers[name]?.(...args)])) });
    return () => patch(without("handlers", names));
  });
}

/**
 * Runtime override of view flags (`hasSidebar`, `canUpdate`, ...): a map, or
 * an accessor of one (the flags follow it).
 */
export function useDocumentConfig(flags?: Record<string, any> | (() => Record<string, any>)) {
  const patch = useViewOptionsPatch();
  const read = () => (typeof flags === "function" ? flags() : flags) || {};

  createEffect(
    () => JSON.stringify(read()),
    (serialized) => {
      const value = JSON.parse(serialized);
      const names = Object.keys(value);
      if (!names.length) return;
      patch(value);
      return () => patch((prev) => {
        const next = { ...prev };
        for (const name of names) delete next[name];
        return next;
      });
    },
  );
}

/**
 * Field event (`change`, `changed`...): `handler(event, ctrl)`. Given the
 * entity's definition, the field name is checked:
 * `useFieldEvent<typeof definition>("customer", "change", …)`.
 */
export function useFieldEvent<D extends EntityDefinition = any>(
  field?: FormField<D>,
  event?: string,
  handler?: (event: any, ctrl: any) => unknown,
) {
  const doc = useDocument();

  onSettled(() => {
    const ctrl = doc.ctrl;
    if (!ctrl || !field || !event) return;
    ctrl.fields.on(field, event, (e) => handler?.(e, ctrl));
    return () => ctrl.fields.off(field, event);
  });
}
