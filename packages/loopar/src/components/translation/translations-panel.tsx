import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import loopar, { elementsDict } from "loopar";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { Textarea } from "@cn/components/ui/textarea";
import { Badge } from "@cn/components/ui/badge";
import { Switch } from "@cn/components/ui/switch";
import { cn } from "@cn/lib/utils";
import { LoaderCircleIcon, SparklesIcon } from "@@tools/icons";
import { __, languageName } from "@global/i18n";
import { contentTexts, parseTranslations, compactTranslations, entryValue, entryState, makeEntry, isMachine } from "@global/i18n-content";

const LONG_TEXT = 90;
const LONG_ELEMENTS = new Set(["markdown", "markdown_input", "textarea"]);

export const definitionOf = (element?) => elementsDict[element]?.def;

/** Builders whose content is website text, written in the site's default language. */
export const WEBSITE_BUILDERS = new Set(["Page Builder", "Contact Form Builder"]);

/**
 * Base language and target languages of what is being translated:
 * website content (pages, contact forms, records shown on the site) is
 * written in the site's default language and goes to the site's other
 * languages; desk definitions (entities, forms) are written in English
 * and go to the languages that have a dictionary.
 */
export function translationTargets(meta?, website?) {
  return website
    ? { base: meta?.content_languages?.base || "en", languages: meta?.content_languages?.languages || [] }
    : { base: "en", languages: meta?.ui_languages || [] };
}

/** Translatable texts of a layout (doc_structure nodes or its JSON). */
export function layoutTexts(structure?) {
  try {
    const nodes = typeof structure === "string" ? JSON.parse(structure || "[]") : structure || [];
    return contentTexts(nodes, definitionOf);
  } catch {
    return [];
  }
}

/** Languages to show: the targets plus any already present in `value`, never the base. */
export function panelLanguages(value?, base?, languages?) {
  return [...new Set([...languages, ...Object.keys(parseTranslations(value))])].filter((l) => l !== base);
}

/** When there is nothing to translate into. */
export function NoLanguages(props: { website?: boolean }) {
  return (
    <p class="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
      {props.website
        ? __("To translate this content, add languages to the website: App → Website → Languages.")
        : __("There is no dictionary in another language yet: add one in the Translator.")}
    </p>
  );
}

type Text = { key: string; prop: string; value: string; element?: string; label?: string };

/**
 * Translation editor: every text next to its translation in the selected
 * language, like a store's "Translate" screen. Shared by the designer's
 * "Translations" tab (layouts: pages, forms, entities) and the
 * "Translations" section of records with translatable fields.
 *
 * @param value     the `translations` value (JSON text or object)
 * @param onChange  receives the new `translations` JSON text
 * @param texts     [{ key, prop, value, element, label? }] base texts
 * @param mode      "layout" (layer[nodeKey][prop]) | "fields" (layer[field])
 * @param hintFor   optional (text, language) => placeholder (dictionary translation)
 * @param compact   one or few texts (a single field): no "Pending only" filter
 */
export function TranslationsPanel(props: {
  value: any;
  onChange: (value: string) => void;
  texts: Text[];
  languages: string[];
  base: string;
  mode: "layout" | "fields";
  hintFor?: (text: Text, language: string) => string | undefined;
  compact?: boolean;
}) {
  const [language, setLanguage] = createSignal(props.languages[0], { ownedWrite: true });
  const [onlyMissing, setOnlyMissing] = createSignal(false, { ownedWrite: true });
  const [aiBusy, setAiBusy] = createSignal(false, { ownedWrite: true });

  // A language that is no longer offered hands over to the first one.
  createEffect(
    () => props.languages,
    (languages) => { if (languages.length && !languages.includes(language())) setLanguage(languages[0]); },
  );

  const translations = createMemo(() => parseTranslations(props.value));
  const layer = (): Record<string, any> => translations()[language()] || {};
  // Pages: layer[nodeKey][prop]. Records: layer[fieldName].
  const entryOf = (t: Text) => (props.mode === "fields" ? layer()[t.key] : layer()[t.key]?.[t.prop]);
  const valueOf = (t: Text) => entryValue(entryOf(t));
  const stateOf = (t: Text) => entryState(entryOf(t), t.value);
  const done = () => props.texts.filter((t) => stateOf(t) === "translated").length;
  const outdated = () => props.texts.filter((t) => stateOf(t) === "outdated").length;
  const rows = () => (onlyMissing() ? props.texts.filter((t) => stateOf(t) !== "translated") : props.texts);
  const machineCount = () => props.texts.filter((t) => isMachine(entryOf(t))).length;

  // Every edit records the base text it was translated from (see entryState);
  // a person's edit (or review) clears the "machine" mark.
  const updateMany = (pairs: [Text, string][], { machine = false } = {}) => {
    const next = structuredClone(translations());
    const lang = language();
    next[lang] ??= {};
    for (const [t, value] of pairs) {
      const entry = makeEntry(value, t.value, { machine });
      if (props.mode === "fields") next[lang][t.key] = entry;
      else next[lang][t.key] = { ...(next[lang][t.key] || {}), [t.prop]: entry };
    }
    props.onChange(JSON.stringify(compactTranslations(next)));
  };
  const update = (t: Text, value: string) => updateMany([[t, value]]);

  /** Pending texts (missing or outdated) of this language through the AI; stored as unreviewed. */
  const translateWithAI = async () => {
    const pending = props.texts.filter((t) => stateOf(t) !== "translated");
    if (!pending.length) return;
    const id = (t: Text) => `${t.key}|${t.prop}`;
    setAiBusy(true);
    try {
      const r = await loopar.call("Translator", "aiTranslateTexts", {
        freeze: false,
        body: {
          lang: language(),
          from: props.base,
          texts: JSON.stringify(pending.map((t) => ({ id: id(t), text: t.value, context: props.mode === "fields" ? __(t.label) : `${t.element} ${t.prop}` }))),
        },
      });
      const pairs = pending.filter((t) => r.translations?.[id(t)]).map((t) => [t, r.translations[id(t)]] as [Text, string]);
      if (pairs.length) updateMany(pairs, { machine: true });
      loopar.notify(r.failed?.length
        ? __("{0} texts translated; {1} need a person (the AI changed placeholders or tags).", [pairs.length, r.failed.length])
        : __("{0} texts translated. Review them before publishing.", [pairs.length]), r.failed?.length ? "warning" : "success");
    } catch { /* toast shown */ }
    setAiBusy(false);
  };

  const placeholder = (t: Text) => props.hintFor?.(t, language()) || __("Translation in {0}", [languageName(language())]);

  return (
    <div class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-3">
        <Show when={props.languages.length > 1}>
          <div role="tablist" class="flex gap-1 rounded-lg bg-muted/60 p-1">
            <For each={props.languages}>{(l) => (
              <button
                type="button"
                role="tab"
                aria-selected={l === language() ? "true" : "false"}
                onClick={() => setLanguage(l)}
                class={cn("rounded-md px-3 py-1 text-sm font-medium", l === language() ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {languageName(l)}
              </button>
            )}</For>
          </div>
        </Show>
        <span class="text-sm text-muted-foreground">{__("{0} of {1} texts translated", [done(), props.texts.length])}</span>
        <Show when={outdated() > 0}>
          <Badge variant="outline" class="border-amber-500/40 text-amber-700 dark:text-amber-300">{__("{0} outdated", [outdated()])}</Badge>
        </Show>
        <Show when={machineCount() > 0}>
          <Badge variant="outline" class="border-sky-500/40 text-sky-700 dark:text-sky-300">{__("AI, unreviewed: {0}", [machineCount()])}</Badge>
        </Show>
        <Button type="button" variant="secondary" size="sm" disabled={aiBusy() || done() === props.texts.length} onClick={translateWithAI}>
          <Show when={aiBusy()} fallback={<SparklesIcon class="mr-1 size-4" />}><LoaderCircleIcon class="mr-1 size-4 animate-spin" /></Show>
          {__("Translate pending with AI")}
        </Button>
        <Show when={!props.compact}>
          <label class="ml-auto flex items-center gap-2 text-sm">
            <Switch checked={onlyMissing()} onCheckedChange={setOnlyMissing} />
            {__("Pending only")}
          </label>
        </Show>
      </div>

      <Show
        when={rows().length}
        fallback={
          <p class="py-6 text-center text-sm text-muted-foreground">
            {props.texts.length ? __("Every text is translated.") : __("There are no texts to translate yet.")}
          </p>
        }
      >
        <div class="grid gap-x-4 gap-y-3 md:grid-cols-2">
          <div class="hidden text-xs font-semibold uppercase text-muted-foreground md:block">{languageName(props.base)}</div>
          <div class="hidden text-xs font-semibold uppercase text-muted-foreground md:block">{languageName(language())}</div>
          <For each={rows()}>{(t) => {
            const long = t.value.length > LONG_TEXT || t.value.includes("\n") || LONG_ELEMENTS.has(t.element);
            return (
              <div class="contents">
                <div class="min-w-0 rounded-md bg-muted/40 p-2 text-sm">
                  <Badge variant="secondary" class="mb-1 font-normal">{props.mode === "fields" ? __(t.label) : `${t.element} · ${t.prop}`}</Badge>
                  <p class="line-clamp-4 whitespace-pre-wrap break-words text-muted-foreground">{t.value}</p>
                  <Show when={isMachine(entryOf(t)) && stateOf(t) !== "outdated"}>
                    <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-sky-700 dark:text-sky-300">
                      {__("AI translation, unreviewed.")}
                      <button type="button" class="underline" onClick={() => update(t, valueOf(t))}>{__("Mark as reviewed")}</button>
                    </div>
                  </Show>
                  <Show when={stateOf(t) === "outdated"}>
                    <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-amber-700 dark:text-amber-300">
                      {__("The text changed after it was translated.")}
                      <button type="button" class="underline" onClick={() => update(t, valueOf(t))}>{__("Mark as reviewed")}</button>
                    </div>
                  </Show>
                </div>
                <Show
                  when={long}
                  fallback={<Input value={valueOf(t)} placeholder={placeholder(t)} onChange={(e) => update(t, e.currentTarget.value)} />}
                >
                  <Textarea
                    value={valueOf(t)}
                    rows={Math.min(12, Math.max(3, Math.ceil(t.value.length / 80)))}
                    placeholder={placeholder(t)}
                    onChange={(e) => update(t, e.currentTarget.value)}
                  />
                </Show>
              </div>
            );
          }}</For>
        </div>
      </Show>
    </div>
  );
}
