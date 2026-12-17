import { createSignal, Show } from "solid-js";
import { useDocument } from "@loopar/document";
import { useWorkspace } from "@workspace/workspace-context";
import { __, currentLanguage } from "@global/i18n";
import {
  TranslationsPanel, WEBSITE_BUILDERS, translationTargets, layoutTexts, panelLanguages, NoLanguages,
} from "../translation/translations-panel";
import { seoTexts } from "@global/page-seo";

/** True when the document being designed has a `translations` field to keep the layout's translations. */
export function useHasTranslations() {
  const document = useDocument();
  return () => !!document?.docRef?.setValue && String(document?.Document?.Entity?.doc_structure || "").includes('"name":"translations"');
}

/**
 * The designer's "Translations" tab: every text of the layout being
 * designed next to its translation, stored in the document's
 * `translations` field (by node key and prop) — the same storage the
 * element editor's "Languages" modal writes.
 *   - Website layouts (Page Builder, Contact Form Builder): the page in
 *     the site's other languages.
 *   - Desk layouts (Entity, Form Builder…): overrides of the dictionary for
 *     these elements; the dictionary translation shows as the hint.
 */
export function TranslationsTab(props: { metaComponents: any[] }) {
  const document = useDocument();
  const workspace = useWorkspace();
  const [version, refresh] = createSignal(0, { ownedWrite: true });

  const website = () => WEBSITE_BUILDERS.has(document?.Document?.Entity?.name);
  const targets = () => translationTargets(workspace.__META__, website());
  // A page's search/social texts (its `seo` field) are translated with its layout.
  const texts = () => (version(), [...seoTexts(document.docRef?.getValue?.("seo") ?? ""), ...layoutTexts(props.metaComponents)]);
  // Re-read on every change: the "Languages" modal may have changed it meanwhile.
  const value = () => (version(), document.docRef?.getValue?.("translations") ?? "");
  const all = () => panelLanguages(value(), targets().base, targets().languages);

  const hintFor = (t, language) => {
    if (website() || language !== currentLanguage()) return null;
    const hint = __(t.value);
    return hint !== t.value ? hint : null;
  };

  return (
    <Show when={all().length} fallback={<NoLanguages website={website()} />}>
      <div class="p-1">
        <TranslationsPanel
          value={value()}
          onChange={(next) => { document.docRef.setValue("translations", next); refresh((n) => n + 1); }}
          texts={texts()}
          languages={all()}
          base={targets().base}
          mode="layout"
          hintFor={website() ? null : hintFor}
        />
      </div>
    </Show>
  );
}
