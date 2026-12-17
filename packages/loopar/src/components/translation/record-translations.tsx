import { createContext, createMemo, createSignal, Show, untrack, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";
import { BaseFormContext } from "@form-context";
import { FormLabelAddonContext } from "@cn/components/ui/form";
import { Button } from "@cn/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@cn/components/ui/dialog";
import { useWorkspace } from "@workspace/workspace-context";
import { cn } from "@cn/lib/utils";
import { LanguagesIcon } from "@@tools/icons";
import { __, languageName } from "@global/i18n";
import { parseTranslations, entryState, isMachine } from "@global/i18n-content";
import { TranslationsPanel, translationTargets, panelLanguages, NoLanguages } from "./translations-panel";

const TRUE = [1, "1", true, "true"];

/** Translatable fields of an entity structure: [{ key: name, label, element }]. */
export function translatableFields(structure?) {
  const out = [];
  const walk = (nodes?) => {
    for (const n of Array.isArray(nodes) ? nodes : []) {
      if (n?.data?.name && TRUE.includes(n.data.translatable)) {
        out.push({ key: n.data.name, label: n.data.label || n.data.name, element: n.element });
      }
      walk(n?.elements);
    }
  };
  try { walk(typeof structure === "string" ? JSON.parse(structure || "[]") : structure); } catch { /* no fields */ }
  return out;
}

/**
 * Translations of a record's translatable fields, for one form: what the
 * label icons and the header button share. Records with translatable fields
 * are website content (posts, services, the footer…), so they are written in
 * the site's default language and go to its other languages.
 */
type RecordTranslationsState = {
  readonly base: string;
  readonly stored: any;
  setStored: (next: string) => void;
  readonly texts: { key: string; prop: string; label: string; element: string; value: string }[];
  readonly languages: string[];
  readonly fieldNames: Set<string>;
};

const RecordTranslationsContext = createContext<RecordTranslationsState | null>(null);

function useRecordTranslationsState(entity: () => any): () => RecordTranslationsState | null {
  const form = useContext(BaseFormContext);
  const workspace = useWorkspace();
  const fields = createMemo(() => translatableFields(entity()?.doc_structure));
  const targets = () => translationTargets(workspace.__META__, true);

  // Base texts: the current value of each field, as typed in the form.
  const texts = createMemo(() => fields().map((f) => {
    const v = form?.values?.[f.key];
    return { ...f, prop: f.key, value: v == null ? "" : String(v) };
  }));

  const state: RecordTranslationsState = {
    get base() { return targets().base; },
    get stored() { return form?.values?.translations ?? ""; },
    setStored: (next) => form?.setValue("translations", next, { shouldDirty: true }),
    get texts() { return texts(); },
    get languages() { return panelLanguages(form?.values?.translations ?? "", targets().base, targets().languages); },
    get fieldNames() { return new Set(fields().map((f) => f.key)); },
  };

  return () => (form && fields().length ? state : null);
}

/** Worst state of a field across the target languages, for the icon's color. */
function fieldState(state: RecordTranslationsState, key: string) {
  const translations = parseTranslations(state.stored);
  const text = state.texts.find((t) => t.key === key);
  if (!text?.value.trim()) return "empty";
  const entries = state.languages.map((l) => translations[l]?.[key]);
  const states = entries.map((e) => entryState(e, text.value));
  if (states.includes("missing")) return "missing";
  if (states.includes("outdated")) return "outdated";
  if (entries.some((e) => isMachine(e))) return "machine";
  return "translated";
}

const ICON_CLASS = {
  empty: "text-muted-foreground/50",
  missing: "text-muted-foreground",
  outdated: "text-amber-600 dark:text-amber-400",
  machine: "text-sky-600 dark:text-sky-400",
  translated: "text-primary",
};

const STATE_TITLE = {
  empty: () => __("Translations"),
  missing: () => __("Translations: pending"),
  outdated: () => __("Translations: the text changed after it was translated"),
  machine: () => __("Translations: AI, unreviewed"),
  translated: () => __("Translations: up to date"),
};

/** The translation editor of a record, limited to `keys` (one field) or all of them. */
function TranslationsDialog(props: { state: RecordTranslationsState; keys?: string[]; title: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const texts = () => (props.keys
    ? props.state.texts.filter((t) => props.keys.includes(t.key))
    : props.state.texts.filter((t) => t.value.trim() !== ""));
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2"><LanguagesIcon class="size-4" />{props.title}</DialogTitle>
          <DialogDescription>
            <Show when={props.state.languages.length}>
              {__("Written in {0}. Visitors of the site in another language see these texts; empty ones fall back to the original.", [languageName(props.state.base)])}
            </Show>
          </DialogDescription>
        </DialogHeader>
        <Show when={props.state.languages.length} fallback={<NoLanguages website />}>
          <TranslationsPanel
            value={props.state.stored}
            onChange={props.state.setStored}
            texts={texts()}
            languages={props.state.languages}
            base={props.state.base}
            mode="fields"
            compact={!!props.keys}
          />
        </Show>
      </DialogContent>
    </Dialog>
  );
}

/** The icon next to a translatable field's label. */
function FieldTranslateButton(props: { name: string }) {
  const state = useContext(RecordTranslationsContext);
  const [open, setOpen] = createSignal(false, { ownedWrite: true });
  const s = () => fieldState(state, props.name);
  const label = () => state.texts.find((t) => t.key === props.name)?.label || props.name;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={STATE_TITLE[s()]()}
        aria-label={`${__("Translations")} · ${__(label())}`}
        class={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-muted", ICON_CLASS[s()])}
      >
        <LanguagesIcon class="size-4" />
      </button>
      <Show when={open()}>
        <TranslationsDialog state={state} keys={[props.name]} title={`${__("Translations")} · ${__(label())}`} open={open()} onOpenChange={setOpen} />
      </Show>
    </>
  );
}

/**
 * Around a record form: a translate icon next to the label of every
 * translatable field (shown once the site has other languages). Writes the
 * record's `translations` field; nothing to do for entities without
 * translatable fields.
 */
export function RecordTranslations(props: { entity?: any; children?: JSX.Element }) {
  const state = useRecordTranslationsState(() => props.entity);
  const addon = (name: string) => {
    const s = state();
    return s?.languages.length && s.fieldNames.has(name) ? <FieldTranslateButton name={name} /> : null;
  };
  return (
    <Show when={state()} fallback={props.children}>
      {/* The state object is the same while shown; its fields are getters. */}
      <RecordTranslationsContext value={untrack(state)}>
        <FormLabelAddonContext value={addon}>{props.children}</FormLabelAddonContext>
      </RecordTranslationsContext>
    </Show>
  );
}

/** The record's translations state, or null (no translatable fields, or not a record form). */
export const useRecordTranslations = () => useContext(RecordTranslationsContext);

/** Header button: every translatable field of the record at once (AI included). */
export function RecordTranslationsButton() {
  const state = useContext(RecordTranslationsContext);
  const [open, setOpen] = createSignal(false, { ownedWrite: true });
  return (
    <Show when={state}>
      <Button variant="secondary" class="px-2" onClick={() => setOpen(true)} title={__("Translations")} aria-label={__("Translations")}>
        <LanguagesIcon />
        <span class="lp-menu-label pl-1">{__("Translations")}</span>
      </Button>
      <Show when={open()}>
        <TranslationsDialog state={state} title={__("Translations")} open={open()} onOpenChange={setOpen} />
      </Show>
    </Show>
  );
}
