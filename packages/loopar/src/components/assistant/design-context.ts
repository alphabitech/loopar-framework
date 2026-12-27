import { useSyncExternalStore } from "react";

/**
 * The entity or page in the designer, for the assistant: it goes with what is
 * asked as it is on the canvas, saved or not (ai/open-design.ts), and what the
 * assistant proposes for it can be put there.
 */

/** Keys of the elements that are new, or not as they were. */
export interface Marks { added: string[]; changed: string[]; removed: number }
export interface InDesigner {
  /** Null: it is being created. */
  name: string | null;
  type: "Entity" | "Page Builder";
  /** What the form says it will be called. */
  called: () => string;
  tree: () => any[];
  unsaved: () => boolean;
  /** As one more edit of the user: not saved, and undone like any other. */
  put: (elements: any[], marks: Marks, fields?: Record<string, any>) => void;
}

let open: InDesigner | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());
export function openDesigner(designer: InDesigner) {
  open = designer;
  tell();
  return () => { if (open === designer) { open = null; tell(); } };
}
export const inDesigner = () => open;
export const useInDesigner = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => open, () => null);

/** What goes with what is asked. */
export const asSent = (d: InDesigner) => ({ elements: d.tree(), unsaved: d.unsaved(), ...(d.name ? {} : { creating: d.type, name: d.called() }) });
