/*
 * <EntryModal> for the framework's components (links, dialogs, toolbars,
 * boards…). The real one (app/entry-modal.jsx) mounts a whole mini-workspace:
 * App → workspace → document tree, which renders those same components. A
 * direct import from them closed an import cycle around the dialogs, links
 * and workspaces; with Vite an HMR update inside a cycle re-runs all of it.
 * app/entry-modal.jsx registers itself here when the entries load it, and
 * this module imports nothing of the app, so it never takes part in a cycle.
 */

let Impl = null;

/** Called by app/entry-modal.jsx (imported by entry-client / entry-server). */
export function provideEntryModal(component?) {
  Impl = component;
}

export function EntryModal(props?) {
  if (!Impl) throw new Error("EntryModal is not registered: app/entry-modal.jsx must be imported by the entry.");
  return <Impl {...props} />;
}

let PanelImpl = null;

/** Called by app/entry-modal.jsx: the same mini-workspace in place, without a dialog. */
export function provideEntryPanel(component?) {
  PanelImpl = component;
}

/** A record's form (or any desk path) rendered inside a panel: `<EntryPanel initialPath="/desk/…" />`. */
export function EntryPanel(props?) {
  if (!PanelImpl) throw new Error("EntryPanel is not registered: app/entry-modal.jsx must be imported by the entry.");
  return <PanelImpl {...props} />;
}
