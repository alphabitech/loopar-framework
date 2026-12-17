import { createEffect, createMemo, createSignal, For, onSettled, Show, untrack } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { useDocument } from "@loopar/document";
import { PageLayout } from "@loopar/page";
import { loopar, __ } from "loopar";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { Textarea } from "@cn/components/ui/textarea";
import { cn } from "@cn/lib/utils";
import { LanguagesIcon, SaveIcon, SearchIcon, SparklesIcon, Trash2Icon, LoaderCircleIcon, FileCodeIcon } from "@@tools/icons";
import { languageName } from "@global/i18n";
import { Pill, Panel, Empty } from "../../../../debug/ui/shared.tsx";

const call = (action?, opts: Record<string, any> = {}) => loopar.call("Translator", action, { freeze: false, ...opts });
const PAGE = 80;

// Labels are built at render time: __() needs the page's language.
const filters = () => [
  ["all", __("All")],
  ["missing", __("Untranslated")],
  ["suggested", __("Suggestions")],
  ["translated", __("Translated")],
  ["inherited", __("From dependencies")],
  ["orphan", __("No longer used")],
  ["machine", __("AI, unreviewed")],
];

const statusOf = (entry?) => ({
  translated: { tone: "success", label: __("Translated") },
  missing: { tone: "warning", label: __("Untranslated") },
  inherited: { tone: "info", label: __("From {0}", [targetLabel(entry.provider)]) },
  orphan: { tone: "muted", label: __("No longer used") },
})[entry.status];

const targetLabel = (t?) => (t === "framework" ? __("Framework") : t);

/** One string: original, where it is used, its translation and state. */
function Row(props: { entry: any; value?: string | null; override?: string; where: string; onChange: (key: string, value: string | null) => void; machine: boolean; reviewed: boolean; onReview: (key: string) => void }) {
  const entry = () => props.entry;
  const status = () => statusOf(entry());
  const long = () => entry().key.length > 70 || entry().key.includes("\n");
  const shown = () => (props.value !== undefined ? props.value : props.where === "site" ? (props.override || "") : entry().translation);
  const placeholder = () => (props.where === "site" ? (entry().translation || __("Same as the app")) : __("Translation"));
  const sources = () => entry().sources || [];

  return (
    <div class="grid gap-2 border-b border-border py-3 md:grid-cols-2 md:gap-4">
      <div class="min-w-0">
        <p class="whitespace-pre-wrap break-words text-sm">{entry().key}</p>
        <div class="mt-1 flex flex-wrap items-center gap-1.5">
          <Pill tone={status().tone}>{status().label}</Pill>
          <Show when={props.override && props.where !== "site"}><Pill tone="primary">{__("Site override")}</Pill></Show>
          <Show when={props.machine && !props.reviewed}><Pill tone="info">{__("AI, unreviewed")}</Pill></Show>
          <For each={sources().slice(0, 2)}>{(s: string) => (
            <span title={sources().join("\n")} class="inline-flex max-w-full items-center gap-1 truncate text-[11px] text-muted-foreground">
              <FileCodeIcon class="size-3 shrink-0" />{s.split("/").slice(-2).join("/")}
            </span>
          )}</For>
          <Show when={sources().length > 2}><span class="text-[11px] text-muted-foreground" title={sources().join("\n")}>+{sources().length - 2}</span></Show>
        </div>
      </div>
      <div class="flex min-w-0 flex-col gap-1.5">
        <div class="flex items-start gap-2">
          <Dynamic
            component={long() ? Textarea : Input}
            value={shown() ?? ""}
            rows={long() ? 3 : undefined}
            placeholder={placeholder()}
            onInput={(e) => props.onChange(entry().key, e.currentTarget.value)}
            class={cn(props.value !== undefined && "border-primary")}
          />
          <Show when={entry().status === "orphan" && props.where === "app"}>
            <Button type="button" variant="ghost" size="icon" title={__("Remove from the dictionary")} onClick={() => props.onChange(entry().key, null)}>
              <Trash2Icon class="size-4" />
            </Button>
          </Show>
        </div>
        <Show when={props.machine && !props.reviewed && props.value === undefined}>
          <button type="button" onClick={() => props.onReview(entry().key)} class="self-start text-xs text-muted-foreground underline hover:text-foreground">
            {__("Mark as reviewed")}
          </button>
        </Show>
        <Show when={entry().suggestion && !shown()}>
          <button
            type="button"
            onClick={() => props.onChange(entry().key, entry().suggestion.translation)}
            class="flex items-start gap-1.5 rounded-md bg-primary/5 p-2 text-left text-xs text-muted-foreground hover:bg-primary/10"
          >
            <SparklesIcon class="mt-0.5 size-3.5 shrink-0 text-primary" />
            <span>
              {__("Use \"{0}\" — translation of \"{1}\", its previous wording.", [entry().suggestion.translation, entry().suggestion.from])}
            </span>
          </button>
        </Show>
      </div>
    </div>
  );
}

const selectClass = "h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground";

function TranslatorView(props: { data: any }) {
  // The page's catalog of apps and languages: loaded with the page.
  const data = untrack(() => props.data);
  const [target, setTarget] = createSignal<string>(data.targets.includes("loopar") ? "loopar" : data.targets[0], { ownedWrite: true });
  const [lang, setLang] = createSignal<string>(data.defaultLanguage, { ownedWrite: true });
  const [where, setWhere] = createSignal<string>(data.development ? "app" : "site", { ownedWrite: true });
  const [catalog, setCatalog] = createSignal<any>(null, { ownedWrite: true });
  const [loading, setLoading] = createSignal(false, { ownedWrite: true });
  const [saving, setSaving] = createSignal(false, { ownedWrite: true });
  const [filter, setFilter] = createSignal("missing", { ownedWrite: true });
  const [query, setQuery] = createSignal("", { ownedWrite: true });
  const [limit, setLimit] = createSignal(PAGE, { ownedWrite: true });
  const [changes, setChanges] = createSignal<Record<string, any>>({}, { ownedWrite: true });
  // AI proposals not saved yet (key → text) and saved AI translations accepted as they are.
  const [aiDraft, setAiDraft] = createSignal<Record<string, any>>({}, { ownedWrite: true });
  const [reviewed, setReviewed] = createSignal(new Set<string>(), { ownedWrite: true });
  const [aiBusy, setAiBusy] = createSignal(false, { ownedWrite: true });
  const languages = createMemo(() => [...new Set<string>([...data.languages, lang()])].sort());
  const dirty = () => Object.keys(changes()).length + reviewed().size;
  const savedMachine = (e: any) => (where() === "site" ? !!e.overrideMachine : !!e.machine);
  const isMachine = (e: any) => (changes()[e.key] !== undefined ? aiDraft()[e.key] === changes()[e.key] : savedMachine(e));

  const reset = (next: any) => {
    setCatalog(() => next);
    setChanges({});
    setAiDraft({});
    setReviewed(new Set<string>());
  };

  const load = async (t: string, l: string) => {
    setLoading(true);
    try {
      const r = await call("catalog", { query: { target: t, lang: l } });
      reset(r.catalog);
    } catch { /* toast shown */ }
    setLoading(false);
  };

  createEffect(() => [target(), lang()] as const, ([t, l]) => { load(t, l); });

  const save = async () => {
    if (!dirty()) return;
    setSaving(true);
    try {
      const machine = Object.keys(changes()).filter((k) => aiDraft()[k] !== undefined && aiDraft()[k] === changes()[k]);
      const r = await call("save", {
        body: { target: target(), lang: lang(), where: where(), changes: JSON.stringify(changes()), machine: JSON.stringify(machine), reviewed: JSON.stringify([...reviewed()]) },
      });
      reset(r.catalog);
      loopar.notify(__("{0} translations saved", [r.result.changed]));
    } catch { /* toast shown */ }
    setSaving(false);
  };

  /** Untranslated texts through the AI: they arrive as unsaved changes marked "AI". */
  const translateWithAI = async () => {
    setAiBusy(true);
    try {
      const r = await call("aiTranslate", { body: { target: target(), lang: lang() } });
      const got: Record<string, any> = r.translations || {};
      setChanges((c) => ({ ...c, ...got }));
      setAiDraft((d) => ({ ...d, ...got }));
      const n = Object.keys(got).length;
      loopar.notify(
        r.failed?.length
          ? __("{0} texts translated; {1} need a person (the AI changed placeholders or tags).", [n, r.failed.length])
          : r.remaining
            ? __("{0} texts translated, {1} left: run it again after saving.", [n, r.remaining])
            : __("{0} texts translated. Review them and save.", [n]),
        r.failed?.length ? "warning" : "success"
      );
    } catch { /* toast shown */ }
    setAiBusy(false);
  };

  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const guardSwitch = (fn: (value: string) => void) => (value: string) => {
    if (!dirty()) return fn(value);
    loopar.confirm(__("Discard the unsaved translations?"), () => fn(value));
  };

  const entries = () => catalog()?.entries || [];
  const counts = createMemo(() => {
    const c = { all: 0, missing: 0, suggested: 0, translated: 0, inherited: 0, orphan: 0, machine: 0 };
    for (const e of entries()) {
      if (e.status !== "orphan") c.all++;
      c[e.status]++;
      if (e.suggestion) c.suggested++;
      if (isMachine(e) && !reviewed().has(e.key)) c.machine++;
    }
    return c;
  });

  const visible = createMemo(() => {
    const q = query().trim().toLowerCase();
    const f = filter();
    return entries().filter((e) => {
      const out = f === "all" ? e.status === "orphan"
        : f === "suggested" ? !e.suggestion
        : f === "machine" ? !(isMachine(e) && !reviewed().has(e.key))
        : e.status !== f;
      if (out) return false;
      if (!q) return true;
      return e.key.toLowerCase().includes(q) || (e.translation || "").toLowerCase().includes(q) || (changes()[e.key] || "").toLowerCase().includes(q);
    });
  });

  const total = () => counts().all || 0;
  const done = () => counts().translated + counts().inherited;
  const percent = () => (total() ? Math.round((done() / total()) * 100) : 0);

  return (
    <div class="flex flex-col gap-4">
      <Panel bodyClass="flex flex-col gap-4">
        <div class="flex flex-wrap items-end gap-3">
          <label class="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            {__("App")}
            <select class={selectClass} value={target()} onChange={(e) => guardSwitch(setTarget)(e.currentTarget.value)}>
              <For each={data.targets}>{(t: string) => <option value={t} selected={t === target()}>{targetLabel(t)}</option>}</For>
            </select>
          </label>
          <label class="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            {__("Language")}
            <select class={selectClass} value={lang()} onChange={(e) => guardSwitch(setLang)(e.currentTarget.value)}>
              <For each={languages()}>{(l) => <option value={l} selected={l === lang()}>{languageName(l)}</option>}</For>
              <optgroup label={__("Add a language")}>
                <For each={data.allLanguages.filter((l) => !languages().includes(l))}>{(l: string) => <option value={l}>{languageName(l)}</option>}</For>
              </optgroup>
            </select>
          </label>
          <div class="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            {__("Save to")}
            <div role="tablist" class="flex h-9 gap-1 rounded-lg bg-muted/60 p-1">
              <For each={[["app", __("The app's file")], ["site", __("This site only")]]}>{([value, label]) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={where() === value ? "true" : "false"}
                  disabled={value === "app" && !data.development}
                  title={value === "app" && !data.development ? __("Apps' files are edited in development") : undefined}
                  onClick={() => guardSwitch(setWhere)(value)}
                  class={cn("rounded-md px-3 text-sm font-medium disabled:opacity-40", where() === value ? "bg-background text-foreground shadow-sm" : "hover:text-foreground")}
                >
                  {label}
                </button>
              )}</For>
            </div>
          </div>
          <Button type="button" variant="secondary" class="ml-auto" disabled={aiBusy() || !counts().missing} onClick={translateWithAI}>
            <Show when={aiBusy()} fallback={<SparklesIcon class="mr-1 size-4" />}><LoaderCircleIcon class="mr-1 size-4 animate-spin" /></Show>
            {__("Translate pending with AI")}
          </Button>
          <Button type="button" disabled={!dirty() || saving()} onClick={save}>
            <Show when={saving()} fallback={<SaveIcon class="mr-1 size-4" />}><LoaderCircleIcon class="mr-1 size-4 animate-spin" /></Show>
            {dirty() ? __("Save {0} changes", [dirty()]) : __("Save")}
          </Button>
        </div>

        <div class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between text-sm">
            <span>{__("{0} of {1} texts translated", [done(), total()])}</span>
            <span class="text-muted-foreground">{catalog()?.file}</span>
          </div>
          <div class="h-2 overflow-hidden rounded-full bg-muted">
            <div class="h-full bg-primary transition-all" style={{ width: `${percent()}%` }} />
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div role="tablist" class="flex flex-wrap gap-1 rounded-lg bg-muted/60 p-1">
            <For each={filters()}>{([value, label]) => (
              <button
                type="button"
                role="tab"
                aria-selected={filter() === value ? "true" : "false"}
                onClick={() => { setFilter(value); setLimit(PAGE); }}
                class={cn("rounded-md px-2.5 py-1 text-xs font-medium", filter() === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {label} <span class="tabular-nums opacity-70">{counts()[value] ?? 0}</span>
              </button>
            )}</For>
          </div>
          <div class="relative ml-auto w-full max-w-xs">
            <SearchIcon class="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input class="pl-8" value={query()} placeholder={__("Search texts…")} onInput={(e) => { setQuery(e.currentTarget.value); setLimit(PAGE); }} />
          </div>
        </div>
      </Panel>

      <Panel bodyClass="py-0">
        <Show
          when={!(loading() && !catalog())}
          fallback={<Empty>{__("Reading the app's texts…")}</Empty>}
        >
          <Show
            when={visible().length}
            fallback={<Empty>{filter() === "missing" ? __("Every text is translated.") : __("No texts here.")}</Empty>}
          >
            <For each={visible().slice(0, limit())}>{(e: any) => (
              <Row
                entry={e}
                where={where()}
                override={e.override}
                value={changes()[e.key]}
                machine={isMachine(e)}
                reviewed={reviewed().has(e.key)}
                onReview={(key) => setReviewed((r) => new Set(r).add(key))}
                onChange={(key, value) => setChanges((c) => ({ ...c, [key]: value }))}
              />
            )}</For>
            <Show when={visible().length > limit()}>
              <div class="py-3 text-center">
                <Button type="button" variant="secondary" onClick={() => setLimit(limit() + PAGE)}>
                  {__("Show {0} more", [Math.min(PAGE, visible().length - limit())])}
                </Button>
              </div>
            </Show>
          </Show>
        </Show>
      </Panel>
    </div>
  );
}

export default function TranslatorPage() {
  const document = useDocument();
  const data = () => document.Document?.data;
  return (
    <PageLayout>
      <Show when={data()} fallback={<Empty><LanguagesIcon class="mx-auto mb-2 size-6" /></Empty>}>
        <TranslatorView data={data()} />
      </Show>
    </PageLayout>
  );
}
