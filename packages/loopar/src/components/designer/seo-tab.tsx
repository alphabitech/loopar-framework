import { createSignal, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useDocument } from "@loopar/document";
import { __ } from "@global/i18n";
import { cn } from "@cn/lib/utils";
import { Input } from "@cn/components/ui/input";
import { Textarea } from "@cn/components/ui/textarea";
import { Switch } from "@cn/components/ui/switch";
import { parsePageSeo, SEO_LIMITS } from "@global/page-seo";

/** True when the document being designed has an `seo` field (website pages). */
export function useHasSeo() {
  const document = useDocument();
  return () => !!document?.docRef?.setValue && String(document?.Document?.Entity?.doc_structure || "").includes('"name":"seo"');
}

function Field(props: { label: string; hint?: string; count?: number; limit?: number; children?: JSX.Element }) {
  return (
    <label class="flex flex-col gap-1.5">
      <span class="flex items-baseline justify-between gap-3 text-sm font-medium">
        {props.label}
        <Show when={props.limit}>
          <span class={cn("text-xs font-normal tabular-nums", props.count > props.limit ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
            {props.count}/{props.limit}
          </span>
        </Show>
      </span>
      {props.children}
      <Show when={props.hint}><span class="text-xs text-muted-foreground">{props.hint}</span></Show>
    </label>
  );
}

/** How the page reads in a search result. */
function SearchPreview(props: { title?: string; description?: string; path?: string }) {
  const host = typeof window !== "undefined" ? window.location.host : "";
  return (
    <div class="rounded-lg border bg-card p-4">
      <p class="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">{__("Search result preview")}</p>
      <p class="truncate text-xs text-muted-foreground">{host}{props.path ? ` › ${props.path}` : ""}</p>
      <p class="truncate text-lg leading-snug text-blue-700 dark:text-blue-400">{props.title || __("Page title")}</p>
      <p class="line-clamp-2 text-sm text-muted-foreground">
        {props.description || __("Without a description, search engines pick a fragment of the page.")}
      </p>
    </div>
  );
}

/**
 * The designer's "SEO" tab: what search engines and social networks read of
 * the page (title, description, share image, indexing), stored in the
 * document's `seo` field and rendered as head tags — not as canvas elements.
 * Its texts are translated in the "Translations" tab with the rest of the page.
 */
export function SeoTab() {
  const document = useDocument();
  const [version, refresh] = createSignal(0, { ownedWrite: true });

  // Read on every change: undo/redo and other tabs may have changed it meanwhile.
  const seo = () => (version(), parsePageSeo(document.docRef?.getValue?.("seo")));
  // Stored as typed (the server trims and drops empty fields on save).
  const set = (field: string, value: unknown) => {
    document.docRef.setValue("seo", JSON.stringify({ ...seo(), [field]: value }));
    refresh((n) => n + 1);
  };
  const text = (field: string) => String(seo()[field] ?? "");
  const noindex = () => [1, "1", true, "true"].includes(seo().noindex);

  return (
    <div class="grid gap-6 p-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div class="flex flex-col gap-5">
        <Field label={__("Title")} count={text("title").length} limit={SEO_LIMITS.title}
          hint={__("Shown in the browser tab and as the headline of the search result.")}>
          <Input value={text("title")} onInput={(e) => set("title", e.currentTarget.value)} />
        </Field>

        <Field label={__("Description")} count={text("description").length} limit={SEO_LIMITS.description}
          hint={__("One or two sentences that say what the page offers.")}>
          <Textarea rows={3} value={text("description")} onInput={(e) => set("description", e.currentTarget.value)} />
        </Field>

        <Field label={__("Share image")}
          hint={__("Image shown when the page is shared (URL or site path). 1200×630 works everywhere.")}>
          <Input value={text("image")} placeholder="/assets/public/share.jpg" onInput={(e) => set("image", e.currentTarget.value)} />
        </Field>

        <details class="rounded-lg border p-4">
          <summary class="cursor-pointer text-sm font-medium">{__("Social networks and advanced")}</summary>
          <div class="mt-4 flex flex-col gap-5">
            <Field label={__("Social title")} hint={__("Leave empty to use the title.")}>
              <Input value={text("og_title")} placeholder={text("title")} onInput={(e) => set("og_title", e.currentTarget.value)} />
            </Field>
            <Field label={__("Social description")} hint={__("Leave empty to use the description.")}>
              <Textarea rows={2} value={text("og_description")} placeholder={text("description")} onInput={(e) => set("og_description", e.currentTarget.value)} />
            </Field>
            <Field label={__("Additional head tags")}
              hint={__("One per line: meta | name=keywords | content=a, b")}>
              <Textarea rows={3} class="font-mono text-xs" value={text("extra")} onInput={(e) => set("extra", e.currentTarget.value)} />
            </Field>
          </div>
        </details>

        <label class="flex items-start gap-3">
          <Switch checked={noindex()} onCheckedChange={(on) => set("noindex", on ? 1 : 0)} />
          <span class="flex flex-col">
            <span class="text-sm font-medium">{__("Hide this page from search engines")}</span>
            <span class="text-xs text-muted-foreground">{__("The page stays online; it is only left out of search results.")}</span>
          </span>
        </label>
      </div>

      <div class="flex flex-col gap-4">
        <SearchPreview title={text("title")} description={text("description")} path={document.name} />
        <p class="text-xs text-muted-foreground">
          {__("The canonical address, the language tags and the site's structured data are added automatically.")}
        </p>
      </div>
    </div>
  );
}
