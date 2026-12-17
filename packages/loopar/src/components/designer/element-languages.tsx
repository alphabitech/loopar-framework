import { createSignal, For, Show } from "solid-js";
import { useDocument } from "@loopar/document";
import { useWorkspace } from "@workspace/workspace-context";
import { elementsDict } from "@global/element-definition";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { Textarea } from "@cn/components/ui/textarea";
import { Badge } from "@cn/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@cn/components/ui/dialog";
import { LanguagesIcon, LoaderCircleIcon, SparklesIcon } from "@@tools/icons";
import { WEBSITE_BUILDERS, translationTargets } from "../translation/translations-panel";
import loopar from "loopar";
import { __, currentLanguage, languageName } from "@global/i18n";
import {
  contentTextProps, parseTranslations, compactTranslations, entryValue, entryState, makeEntry, isMachine,
} from "@global/i18n-content";

const LONG_TEXT = 90;

/**
 * "Languages" of the element being edited in the designer: its texts in
 * each language, stored in the record's `translations` (by node key and
 * prop). On website pages they are the page's translations; on entities
 * and forms they override the dictionary for this element only (a label
 * that needs another wording in its context).
 */
export function ElementLanguages(props: { elementKey: string; element: string; data: Record<string, any> }) {
  const document = useDocument();
  const workspace = useWorkspace();
  const [open, setOpen] = createSignal(false, { ownedWrite: true });
  const [draft, setDraft] = createSignal<Record<string, string>>({}, { ownedWrite: true });
  // What the AI proposed, per draft key: kept "machine" while left unchanged.
  const [fromAI, setFromAI] = createSignal<Record<string, string>>({}, { ownedWrite: true });
  const [aiBusy, setAiBusy] = createSignal(false, { ownedWrite: true });

  const docRef = () => document?.docRef;
  const builder = () => document?.Document?.Entity?.name;
  const website = () => WEBSITE_BUILDERS.has(builder());
  const hasField = () => String(document?.Document?.Entity?.doc_structure || "").includes('"name":"translations"');
  const targets = () => translationTargets(workspace.__META__, website());
  const texts = () => contentTextProps(props.element, elementsDict[props.element]?.def)
    .filter((p) => typeof props.data?.[p] === "string" && props.data[p].trim() !== "");

  const read = () => parseTranslations(docRef().getValue?.("translations") ?? docRef().Form?.getValues?.("translations"));

  const start = () => {
    const all = read();
    const next: Record<string, string> = {};
    const machine: Record<string, string> = {};
    for (const lang of targets().languages) {
      for (const p of texts()) {
        const entry = all[lang]?.[props.elementKey]?.[p];
        next[`${lang}|${p}`] = entryValue(entry);
        if (isMachine(entry)) machine[`${lang}|${p}`] = entryValue(entry);
      }
    }
    setDraft(next);
    setFromAI(machine);
    setOpen(true);
  };

  const save = () => {
    const all = read();
    for (const lang of targets().languages) {
      for (const p of texts()) {
        const value = draft()[`${lang}|${p}`] ?? "";
        const prev = all[lang]?.[props.elementKey]?.[p];
        const machine = fromAI()[`${lang}|${p}`] !== undefined && fromAI()[`${lang}|${p}`] === value;
        if (value === entryValue(prev) && entryState(prev, props.data[p]) !== "outdated" && machine === isMachine(prev)) continue;
        all[lang] ??= {};
        all[lang][props.elementKey] = { ...(all[lang][props.elementKey] || {}), [p]: makeEntry(value, props.data[p], { machine }) };
      }
    }
    docRef().setValue("translations", JSON.stringify(compactTranslations(all)));
    setOpen(false);
  };

  /** Empty fields of every language through the AI (marked until a person changes or keeps them). */
  const translateWithAI = async () => {
    setAiBusy(true);
    try {
      const proposed: Record<string, string> = {};
      for (const lang of targets().languages) {
        const empty = texts().filter((p) => !draft()[`${lang}|${p}`]);
        if (!empty.length) continue;
        const r = await loopar.call("Translator", "aiTranslateTexts", {
          freeze: false,
          body: { lang, from: targets().base, texts: JSON.stringify(empty.map((p) => ({ id: p, text: props.data[p], context: `${props.element} ${p}` }))) },
        });
        for (const p of empty) if (r.translations?.[p]) proposed[`${lang}|${p}`] = r.translations[p];
      }
      setDraft((d) => ({ ...d, ...proposed }));
      setFromAI((m) => ({ ...m, ...proposed }));
    } catch { /* toast shown */ }
    setAiBusy(false);
  };

  return (
    <Show when={hasField() && docRef()?.setValue && texts().length}>
      <Button type="button" variant="ghost" size="sm" class="h-7 gap-1 px-2" onClick={start} title={__("Texts of this element in other languages")}>
        <LanguagesIcon class="size-4" />
      </Button>
      <Show when={open()}>
        <Dialog open={open()} onOpenChange={setOpen}>
          <DialogContent class="max-h-[85vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{__("Languages")} · {props.element}</DialogTitle>
              <DialogDescription>
                {website()
                  ? __("This element's texts in the site's other languages. Empty: the {0} text is shown.", [languageName(targets().base)])
                  : __("Overrides the dictionary for this element only. Empty: the dictionary translation is used.")}
              </DialogDescription>
            </DialogHeader>
            <Show
              when={targets().languages.length}
              fallback={
                <p class="text-sm text-muted-foreground">
                  {website()
                    ? __("To translate this content, add languages to the website: App → Website → Languages.")
                    : __("There is no dictionary in another language yet: add one in the Translator.")}
                </p>
              }
            >
              <div class="flex flex-col gap-5">
                <For each={texts()}>{(p) => (
                  <div class="flex flex-col gap-2">
                    <div class="rounded-md bg-muted/40 p-2 text-sm">
                      <Badge variant="secondary" class="mb-1 font-normal">{p} · {languageName(targets().base)}</Badge>
                      <p class="whitespace-pre-wrap break-words text-muted-foreground">{props.data[p]}</p>
                    </div>
                    <For each={targets().languages}>{(lang) => {
                      const key = `${lang}|${p}`;
                      const long = props.data[p].length > LONG_TEXT || props.data[p].includes("\n");
                      const outdated = () => entryState(read()[lang]?.[props.elementKey]?.[p], props.data[p]) === "outdated";
                      const machine = () => fromAI()[key] !== undefined && fromAI()[key] === draft()[key];
                      // On the desk's own language the dictionary translation is the hint.
                      const hint = !website() && lang === currentLanguage() ? __(props.data[p]) : "";
                      const placeholder = hint && hint !== props.data[p] ? hint : __("Translation in {0}", [languageName(lang)]);
                      const change = (e) => setDraft((d) => ({ ...d, [key]: e.currentTarget.value }));
                      return (
                        <label class="grid gap-1 text-xs font-medium text-muted-foreground sm:grid-cols-[8rem_1fr] sm:items-start sm:gap-3">
                          <span class="pt-2">
                            {languageName(lang)}
                            <Show when={outdated()}><span class="block font-normal text-amber-700 dark:text-amber-300">{__("Outdated")}</span></Show>
                            <Show when={machine()}><span class="block font-normal text-sky-700 dark:text-sky-300">{__("AI, unreviewed")}</span></Show>
                          </span>
                          <Show when={long} fallback={<Input value={draft()[key] ?? ""} placeholder={placeholder} onInput={change} />}>
                            <Textarea value={draft()[key] ?? ""} rows={4} placeholder={placeholder} onInput={change} />
                          </Show>
                        </label>
                      );
                    }}</For>
                  </div>
                )}</For>
              </div>
            </Show>
            <DialogFooter class="gap-2 sm:justify-between">
              <Show when={targets().languages.length > 0} fallback={<span />}>
                <Button type="button" variant="ghost" disabled={aiBusy()} onClick={translateWithAI}>
                  <Show when={aiBusy()} fallback={<SparklesIcon class="mr-1 size-4" />}><LoaderCircleIcon class="mr-1 size-4 animate-spin" /></Show>
                  {__("Fill empty ones with AI")}
                </Button>
              </Show>
              <span class="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{__("Cancel")}</Button>
                <Show when={targets().languages.length > 0}><Button type="button" onClick={save}>{__("Apply")}</Button></Show>
              </span>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Show>
    </Show>
  );
}
