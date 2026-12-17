/**
 * useFormDraft — autosave + restore of unsaved form work (see draft-store).
 *
 * Lifecycle, tied to the form's dirty state so the save flow needs no
 * changes:
 *   mount    → a stored draft for this user+document is offered back:
 *              silently when the reload was the app's own (new version) and
 *              nothing conflicts, otherwise through a confirm (restore/discard).
 *              Until that decision, autosave stays off so the draft can't be
 *              overwritten by the pristine form.
 *   editing  → debounced write of the DIRTY fields only.
 *   saved    → FormController.send resets the form (keepValues) → not dirty →
 *              the draft is removed (plus an explicit afterSave removal, which
 *              also holds off the unmount flush until the next render).
 *   unload / app-triggered reload / unmount → synchronous flush.
 *
 * Only for authenticated users on a saveable document (Entity + meta.action),
 * never in the auth workspace, never for sensitive fields. A form can opt out
 * with `docRef.drafts = false`.
 */
import { onCleanup, onSettled } from "solid-js";
import { loopar } from "loopar";
import Emitter from "@services/emitter/emitter";
import { elementsDict } from "@global/element-definition";
import { draftStore, draftKey, collectFields, sanitizeValue } from "./draft-store.ts";
import { versionWatch } from "./version-watch.ts";

const AUTOSAVE_DELAY = 500;

/** Emitted when the user discards a form draft; self-managed inputs (designer) drop theirs too. */
export const FORM_DRAFT_DISCARD = "form-draft:discard";

const ownsDraft = (el?) => !!elementsDict[el?.element]?.def?.ownsDraft;

function draftIdentity(docRef?) {
  if (typeof window === "undefined" || !docRef || docRef.drafts === false) return null;
  const Document: Record<string, any> = docRef.Document || {};
  const entity = Document.Entity?.name;
  if (!entity || !Document.meta?.action) return null;
  if (loopar.workspace === "auth") return null;
  const user = loopar.user?.name || globalThis.__user__;
  if (!user) return null;
  const name = Document.isNew ? null : (docRef.__DOCUMENT_NAME__ || null);
  return { site: globalThis.__site__ || null, user, entity, name, path: window.location.pathname };
}

/**
 * Same value for draft purposes: blanks are equal to each other (undefined,
 * null, "", []), the rest compares loosely ("1" vs 1, objects by content).
 * The form marks a field dirty when it goes from an undefined default
 * to "" (typed, then cleared) — that is not unsaved work and must not keep a
 * draft (nor a "restore" prompt) alive.
 */
const isBlank = (v?) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
const sameDraftValue = (a?, b?) => {
  if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b);
  const norm = (v?) => (typeof v === "object" ? JSON.stringify(v) : String(v));
  return norm(a) === norm(b);
};

function ago(ts?) {
  const min = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (min < 1) return "moments ago";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

/**
 * Called once when the form is created (in its owner): `STRUCTURE` is read
 * once, the document of a form does not change under it.
 */
export function useFormDraft({ form, docRef, STRUCTURE }: Record<string, any>) {
  // Null on the server and where drafts don't apply. The primitives below are
  // still created on both sides (they number the hydration ids); they just
  // do nothing without a key.
  const id = draftIdentity(docRef);
  const key = id ? draftKey(id) : null;

  const fileElements = [(globalThis as any).IMAGE_INPUT, (globalThis as any).FILE_INPUT].filter(Boolean);
  const fields: Record<string, any> = collectFields(STRUCTURE || [], fileElements, ownsDraft);
  // Never stored nor restored by the form draft.
  fields.skip = new Set([...fields.sensitive, ...fields.selfManaged]);

  const readyRef = { current: false };
  // The user already chose to keep this draft (Restore / closing the prompt):
  // later reloads restore it silently instead of asking again every time.
  const acceptedRef = { current: false };
  // The record's __version__ when editing began (it travels with the form data).
  const baseRef = { current: form.formState.defaultValues?.__version__ ?? null };

  // True from a successful save until the next change: when the save also
  // unmounts the form in the same step (a modal that closes on save), the
  // unmount flush must not write the draft right back.
  const savedRef = { current: false };

  const persist = (reason = "edit") => {
    if (!id || !readyRef.current) return;
    if (savedRef.current) {
      draftStore.remove(key);
      return;
    }
    const values: Record<string, any> = {};
    const defaults: Record<string, any> = form.formState.defaultValues || {};
    for (const name of Object.keys(form.formState.dirtyFields || {})) {
      if (fields.skip.has(name)) continue;
      const v = sanitizeValue(form.getValues(name));
      // Back to what the form started with (e.g. typed, then cleared): nothing to keep.
      if (v === undefined || sameDraftValue(v, sanitizeValue(defaults[name]))) continue;
      values[name] = v;
    }
    if (!Object.keys(values).length) {
      draftStore.remove(key);
      return;
    }
    draftStore.write(key, {
      ...id,
      base: baseRef.current,
      reason,
      accepted: acceptedRef.current,
      build: versionWatch.latest || versionWatch.booted,
      values,
    });
  };
  const persistRef = { current: persist };

  // Restore (once, when the form has mounted).
  onSettled(() => {
    if (!key) return;

    const draft = draftStore.read(key);
    if (!draft) { readyRef.current = true; return; }

    const defaults: Record<string, any> = form.formState.defaultValues || {};
    const restorable: Record<string, any> = {};
    const dropped = [];
    for (const [name, value] of Object.entries(draft.values)) {
      if (fields.skip.has(name)) continue; // owned elsewhere (or a secret): ignore silently
      if (!fields.all.has(name)) { dropped.push(name); continue; }
      // Same as what the form already shows (drafts written before blanks were
      // filtered out): restoring it changes nothing, so it is not worth a prompt.
      if (sameDraftValue(value, sanitizeValue(defaults[name]))) continue;
      restorable[name] = value;
    }
    if (!Object.keys(restorable).length) {
      draftStore.remove(key);
      readyRef.current = true;
      return;
    }

    const current = baseRef.current;
    const conflict = !!(draft.base && current && String(draft.base) !== String(current));

    const apply = () => {
      acceptedRef.current = true;
      for (const [name, value] of Object.entries(restorable)) {
        form.setValue(name, value, { shouldDirty: true });
      }
      readyRef.current = true;
      persistRef.current("edit");
      loopar.notify({
        type: conflict ? "warning" : "success",
        title: "Unsaved changes restored",
        message: conflict
          ? "This record changed on the server after you started editing. Review before saving."
          : "Your unsaved changes were restored. Save when ready.",
      });
      if (dropped.length) {
        loopar.notify({
          type: "warning",
          title: "Some changes could not be restored",
          message: `These fields no longer exist in this version: ${dropped.join(", ")}`,
        });
      }
    };
    const discard = () => {
      acceptedRef.current = false;
      draftStore.remove(key);
      // "Discard" means ALL unsaved work on this record: self-managed inputs
      // may already have restored their own draft on mount — put those fields
      // back to the server value and tell their owners to drop their drafts.
      for (const name of fields.selfManaged) {
        if (form.getFieldState(name).isDirty) form.resetField(name);
      }
      Emitter.emit(FORM_DRAFT_DISCARD, { entity: id.entity, name: docRef?.Document?.name || null });
      readyRef.current = true;
    };

    // Let fields register first; then decide.
    const timer = setTimeout(() => {
      // App-triggered reload, or a draft the user already chose to keep:
      // restore without asking again (the toast still says so).
      if ((versionWatch.lastReload() || draft.accepted) && !conflict) return apply();
      // Discarding is the destructive choice → slide-to-confirm (no loss by a
      // stray click). Restore is the plain button, and closing the dialog
      // (X / Esc / overlay) also restores — confirm() maps a close without an
      // answer to onCancel: the safe default keeps the work.
      loopar.confirm({
        type: "confirm",
        title: "Unsaved changes found",
        content:
          `You have unsaved changes to this ${id.entity} from ${ago(draft.savedAt)}.` +
          (conflict ? " The record was changed on the server since then — review before saving." : "") +
          " Restore them, or slide to discard them for good.",
        slide: true,
        slideText: "Slide to discard changes",
        slideConfirmedText: "Discarded",
        buttons: [
          { name: "ok", text: "Discard", dismiss: true },
          { name: "cancel", text: "Restore", variant: "primary", dismiss: true },
        ],
        // ok/cancel passed as arguments (not in this object) so confirm()
        // wraps them single-resolution: the close that follows a discard can
        // never also trigger a restore.
      }, discard, apply);
    }, 0);
    return () => clearTimeout(timer);
  });

  // Debounced autosave on every change (a save resets the form: a change too).
  let autosave: ReturnType<typeof setTimeout> | undefined;
  const offChange = form.subscribe(() => {
    if (!key) return;
    savedRef.current = false;
    clearTimeout(autosave);
    if (!readyRef.current) return;
    autosave = setTimeout(() => persistRef.current("edit"), AUTOSAVE_DELAY);
  });
  onCleanup(() => { offChange(); clearTimeout(autosave); });

  // Synchronous flushes: app-triggered reload, tab close/hide, leaving the view.
  onSettled(() => {
    if (!key) return;
    const offReload = versionWatch.beforeReload((reason) => persistRef.current(reason || "update"));
    const onHide = () => persistRef.current("edit");
    window.addEventListener("pagehide", onHide);
    const offSaved = docRef?.onFormEvent?.("afterSave", () => {
      savedRef.current = true;
      acceptedRef.current = false;
      draftStore.remove(key);
    });
    return () => {
      offReload();
      offSaved?.();
      window.removeEventListener("pagehide", onHide);
      persistRef.current("edit");
    };
  });
}

export default useFormDraft;
