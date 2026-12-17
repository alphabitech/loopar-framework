import { onCleanup } from "solid-js";
import loopar, { useRealtime } from "loopar";
import { __ } from "@global/i18n";

/**
 * Keeps an open record form in step with changes made elsewhere — another
 * user, a workflow, a customer approving on a link. The server announces each
 * write in the record's room (`doc:<Entity>/<name>`, only the new version);
 * the form then refreshes softly: server values come in and the fields the
 * user is editing (unsaved) are kept, so nothing typed is lost. A save made
 * over an older version is still refused by the record's version check.
 */
export function LiveRecord(props: { ctrl: any }) {
  const ctrl = props.ctrl;
  // The record's room, read live: a new record joins it once saved (create → update).
  const room = () => {
    const Document = ctrl.Document;
    const entity = Document?.Entity?.name;
    const name = Document?.name || Document?.data?.name;
    const live = Document?.meta?.action === "update" && !Document?.isNew && !!entity && !!name
      && !Document?.Entity?.is_single && !ctrl.props?.inModal;
    return live ? `doc:${entity}/${name}` : null;
  };
  const timer: { current: any } = { current: null };
  onCleanup(() => clearTimeout(timer.current));

  useRealtime(() => (room() ? `${room()}:updated` : null), (payload: Record<string, any> = {}) => {
    // Our own save already brought this version.
    if (payload.version != null && String(payload.version) === String(ctrl.recordVersion ?? "")) return;
    clearTimeout(timer.current);
    // Several writes of one change (record + children + hooks) refresh once.
    timer.current = setTimeout(() => {
      const editing = ctrl.hasChanges?.();
      loopar.refresh();
      if (editing || (payload.user && payload.user !== window.__user__)) {
        loopar.notify(
          payload.user && payload.user !== window.__user__
            ? __("Updated by") + ` ${payload.user}` + (editing ? `. ${__("Your unsaved changes were kept.")}` : "")
            : __("This record was updated.") + (editing ? ` ${__("Your unsaved changes were kept.")}` : ""),
          "info",
        );
      }
    }, 400);
  });

  useRealtime(() => (room() ? `${room()}:deleted` : null), () => {
    loopar.notify(__("This record was deleted by someone else."), "warning");
  });

  return null;
}
