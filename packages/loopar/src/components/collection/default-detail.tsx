import { createEffect, createSignal, For, Match, Show, Switch } from "solid-js";
import type { JSX } from "@solidjs/web";
import { loopar } from "loopar";
import fileManager from "@@file/file-manager";
import { ArrowLeftIcon, Loader2, ExternalLinkIcon } from "@@tools/icons";
import ImageCarousel from "./image-carousel.tsx";
import ImageGrid from "./image-grid.tsx";
import { Preview as MarkdownPreview } from "../markdown/preview.tsx";
import DocumentHistory from "../document-history.tsx";
import { __ } from "@global/i18n";
import { formatDate, formatNumber } from "@global/format";

function CommentsBlock(props: { entity: string; item: any }) {
  return (
    <Show when={props.entity && props.item?.name}>
      <section class="border-t pt-10">
        <DocumentHistory
          document={props.entity}
          documentName={props.item.name}
          enableComments
          historyApi={{ action: "comments" }}
          title={__("Comments")}
          class="border-0 bg-transparent"
          emptyMessage={__("No comments yet. Be the first.")}
        />
      </section>
    </Show>
  );
}

const SKIP_FIELDS = new Set([
  "slug", "name", "app", "published",
  "tags", "custom_url",
  "cover_image", "images",
  "title", "summary", "description",
  "parent_id", "parent_document",
]);

function isMetadataField(f?) {
  if (f.element === "_section") return false;
  if (f.element === "image_input") return false;
  if (f.element === "markdown_input") return false;
  if (f.element === "textarea") return false;
  if (f.hidden) return false;
  if (SKIP_FIELDS.has(f.name)) return false;
  return true;
}

function Spinner() {
  return (
    <article class="flex min-h-section-min w-full items-center justify-center" aria-busy="true" aria-live="polite">
      <Loader2 class="h-6 w-6 animate-spin text-muted-foreground opacity-70" />
    </article>
  );
}

function formatValue(field?, value?) {
  if (value == null || value === "") return null;
  if (field.element === "date" || field.element === "date_time") {
    return formatDate(value, "long");
  }
  if (field.element === "switch" || field.element === "checkbox") {
    return value ? __(field.label || "Yes") : null;
  }
  if (field.format === "decimal" || field.format === "int" || field.format === "integer") {
    const n = Number(value);
    if (Number.isNaN(n)) return String(value);
    return formatNumber(n, { maximumFractionDigits: Number.isInteger(n) ? 0 : 2 });
  }
  return String(value);
}

function firstField(fields?, predicate?) {
  for (const f of (fields || [])) {
    if (predicate(f)) return f;
  }
  return null;
}

type DetailProps = {
  slug?: string | null;
  app?: string;
  entity: string;
  fields?: any[];
  preloadedItem?: any;
  onBack?: ((href: string, e?: MouseEvent) => void) | null;
  backHref?: string;
  backLabel?: string;
  showBack?: boolean;
  notFoundMessage?: string;
  layout?: string;
  galleryMode?: string;
  galleryColumns?: number;
  enableComments?: boolean;
};

type Shared = {
  item: any;
  fields: any[];
  entity: string;
  enableComments: boolean;
  backHref: string;
  backLabel: string;
  showBack: boolean;
  handleBack: (e: MouseEvent) => void;
  galleryMode: string;
  galleryColumns: number;
};

/** A collection item's detail page: page (cover hero), gallery or article layout. */
export default function DefaultDetail(props: DetailProps) {
  const backHref = () => props.backHref ?? ".";
  const [item, setItem] = createSignal<any>(props.preloadedItem ?? null, { ownedWrite: true });
  const [loading, setLoading] = createSignal(!props.preloadedItem && !!props.slug, { ownedWrite: true });
  const [error, setError] = createSignal("", { ownedWrite: true });

  const load = async () => {
    if (!props.slug || !props.entity) { setItem(null); setLoading(false); return; }
    setLoading(true);
    setError("");
    try {
      const query: Record<string, any> = { slug: props.slug };
      if (props.app) query.app = String(props.app).trim();
      const res = await loopar.call(props.entity, "publicView", { query, freeze: false });
      setItem(res && res.name ? res : null);
    } catch (e) {
      console.error(`DefaultDetail<${props.entity}> load error:`, e);
      setError(e?.message || "Could not load item.");
      setItem(null);
    } finally {
      setLoading(false);
    }
  };

  createEffect(
    () => [props.preloadedItem, props.slug, props.app, props.entity] as const,
    ([preloaded]) => {
      if (preloaded) { setItem(preloaded); setLoading(false); return; }
      load();
    },
  );

  const handleBack = (e?: MouseEvent) => {
    if (props.onBack) { props.onBack(backHref(), e); return; }
    if (typeof window !== "undefined" && backHref() && !/^https?:\/\//i.test(backHref())) {
      e?.preventDefault();
      // A real navigation (new history entry): the listing opens at the top,
      // while the browser's Back still returns to this detail where it was.
      loopar.navigate(backHref() === "." ? window.location.pathname : backHref());
    }
  };

  const shared = (): Shared => ({
    item: item(),
    fields: props.fields || [],
    entity: props.entity,
    enableComments: !!props.enableComments,
    backHref: backHref(),
    backLabel: props.backLabel ?? "Back",
    showBack: props.showBack !== false,
    handleBack,
    galleryMode: props.galleryMode || "carousel",
    galleryColumns: props.galleryColumns || 3,
  });

  return (
    <Switch>
      <Match when={loading()}><Spinner /></Match>
      <Match when={error()}>
        <article class="min-h-section-min w-full">
          <div class="mx-auto max-w-3xl px-4 py-16 text-center">
            <p class="text-sm text-destructive">{error()}</p>
          </div>
        </article>
      </Match>
      <Match when={!item()}>
        <article class="min-h-section-min w-full">
          <div class="mx-auto flex max-w-3xl flex-col items-center gap-4 px-4 py-16 text-center">
            <p class="text-sm text-muted-foreground">{props.notFoundMessage ?? "Not found, or no longer published."}</p>
            <Show when={props.showBack !== false}>
              <a href={backHref()} onClick={handleBack} class="inline-flex items-center gap-2 text-sm text-primary hover:underline">
                <ArrowLeftIcon class="h-4 w-4" />
                {props.backLabel ?? "Back"}
              </a>
            </Show>
          </div>
        </article>
      </Match>
      <Match when={props.layout === "gallery"}><DetailGallery {...shared()} /></Match>
      <Match when={props.layout === "article"}><DetailArticle {...shared()} /></Match>
      <Match when={true}><DetailPage {...shared()} /></Match>
    </Switch>
  );
}

const WORDS_PER_MINUTE = 220;

function readingMinutes(item?, descField?) {
  const stored = parseInt(item.reading_time, 10);
  if (stored > 0) return stored;
  const text = descField ? String(item[descField.name] || "") : "";
  const words = text.split(/\s+/).filter(Boolean).length;
  return words ? Math.max(1, Math.round(words / WORDS_PER_MINUTE)) : null;
}

const descFieldOf = (fields: any[]) =>
  firstField(fields, (f) => f.element === "markdown_input" && f.name === "description")
  || firstField(fields, (f) => f.element === "markdown_input");

const coverOf = (item: any, fields: any[]) => {
  const field = firstField(fields, (f) => f.element === "image_input" && !f.multiple);
  if (!field) return null;
  return (fileManager.getMappedFiles(item[field.name]) || []).find((f) => f && f.src) || null;
};

const BackLink = (props: { shared: Shared; class: string }) => (
  <Show when={props.shared.showBack}>
    <a href={props.shared.backHref} onClick={props.shared.handleBack} class={props.class}>
      <ArrowLeftIcon class="h-4 w-4" />
      {props.shared.backLabel}
    </a>
  </Show>
);

const Tags = (props: { tags: string[]; class?: string }) => (
  <Show when={props.tags.length > 0}>
    <div class={`flex flex-wrap gap-1.5 ${props.class || ""}`}>
      <For each={props.tags}>{(t) => <span class="rounded-md bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">#{t}</span>}</For>
    </div>
  </Show>
);

function DetailArticle(props: Shared) {
  const item = props.item;
  const descField = descFieldOf(props.fields);
  const dateField = firstField(props.fields, (f) => f.element === "date" || f.element === "date_time");
  const cover = coverOf(item, props.fields);
  const date = formatDate(dateField ? item[dateField.name] : item.__created_at__, "long");
  const minutes = readingMinutes(item, descField);
  const tags: string[] = Array.isArray(item.tags) ? item.tags : [];
  const meta = [item.author, date, minutes ? `${minutes} min read` : null].filter(Boolean);

  return (
    <article class="w-full animate-fade-in-up">
      <header class="mx-auto flex max-w-3xl flex-col gap-4 px-4 pb-8 pt-12 sm:px-6 md:pt-16">
        <BackLink shared={props} class="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground" />
        <Show when={meta.length > 0}>
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs uppercase tracking-wide text-muted-foreground">
            <span class="h-px w-3 bg-primary" />
            <For each={meta}>{(m, i) => (
              <span class="inline-flex items-center gap-2">
                <Show when={i() > 0}><span aria-hidden="true">·</span></Show>
                {m}
              </span>
            )}</For>
          </div>
        </Show>
        <h1 class="text-3xl font-semibold leading-tight tracking-tight md:text-5xl">{item.title || item.name}</h1>
        <Show when={item.summary}><p class="text-lg leading-relaxed text-muted-foreground md:text-xl">{item.summary}</p></Show>
        <Tags tags={tags} />
      </header>

      <Show when={cover}>
        <div class="mx-auto max-w-5xl px-4 sm:px-6">
          <div class="aspect-[16/9] w-full overflow-hidden rounded-2xl border bg-secondary">
            <img src={cover.src} alt={cover.name || item.title} loading="eager" class="h-full w-full object-cover" />
          </div>
        </div>
      </Show>

      <div class="mx-auto flex max-w-3xl flex-col gap-12 px-4 py-10 sm:px-6 md:py-14">
        <Show when={descField && item[descField.name]}>
          <div class="prose-container"><MarkdownPreview source={item[descField.name]} /></div>
        </Show>
        <Show when={props.enableComments}><CommentsBlock entity={props.entity} item={item} /></Show>
      </div>
    </article>
  );
}

function DetailPage(props: Shared) {
  const item = props.item;
  const galleryField = firstField(props.fields, (f) => f.element === "image_input" && f.multiple);
  const descField = descFieldOf(props.fields);
  const cover = coverOf(item, props.fields);
  const kicker = item.category || null;
  const tags: string[] = Array.isArray(item.tags) ? item.tags : [];
  const metadataRows = props.fields.filter((f) => isMetadataField(f) && item[f.name] != null && item[f.name] !== "");

  return (
    <article class="w-full animate-fade-in-up">
      <Show
        when={cover}
        fallback={
          <header class="w-full bg-secondary/30 py-12">
            <div class="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <BackLink shared={props} class="mb-3 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground" />
              <h1 class="text-3xl font-medium leading-tight md:text-5xl">{item.title || item.name}</h1>
            </div>
          </header>
        }
      >
        <header class="relative w-full overflow-hidden bg-secondary">
          <div class="aspect-[21/9] w-full md:aspect-[21/8]">
            <img src={cover.src} alt={cover.name || item.title} loading="eager" class="h-full w-full object-cover" />
          </div>
          <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
          <div class="absolute inset-0 flex items-end">
            <div class="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6 md:pb-12 lg:px-8">
              <BackLink shared={props} class="mb-3 inline-flex items-center gap-2 text-sm text-white/80 transition-colors hover:text-white" />
              <h1 class="text-3xl font-medium leading-tight text-white md:text-5xl lg:text-6xl">{item.title || item.name}</h1>
            </div>
          </div>
        </header>
      </Show>

      <div class="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-12 sm:px-6 md:gap-16 md:py-16 lg:px-8">
        <Show when={kicker || item.summary || (descField && item[descField.name])}>
          <section class="grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-12">
            <div class="flex flex-col gap-4">
              <Show when={kicker}>
                <div class="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                  <span class="h-px w-3 bg-primary" />
                  {kicker}
                </div>
              </Show>
              <Show when={item.summary}><h2 class="text-2xl font-medium leading-tight md:text-3xl">{item.summary}</h2></Show>
              <Tags tags={tags} class="mt-2" />
            </div>
            <Show when={descField && item[descField.name]}>
              <div class="prose-container"><MarkdownPreview source={item[descField.name]} /></div>
            </Show>
          </section>
        </Show>

        <Show when={metadataRows.length > 0}>
          <section class="grid grid-cols-1 gap-x-12 gap-y-3 border-b border-t py-6 md:grid-cols-2">
            <For each={metadataRows}>{(f) => {
              const v = item[f.name];
              const display = formatValue(f, v);
              const isUrl = typeof v === "string" && /^https?:\/\//i.test(v);
              return (
                <Show when={display}>
                  <div class="flex items-baseline justify-between gap-4 border-b py-2 last:border-b-0 md:border-b-0 md:py-1">
                    <span class="shrink-0 text-xs uppercase tracking-wide text-muted-foreground">{f.label || f.name}</span>
                    <Show when={isUrl} fallback={<span class="text-right text-sm">{display}</span>}>
                      <a href={v} target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                        {display}
                        <ExternalLinkIcon class="h-3 w-3 opacity-70" />
                      </a>
                    </Show>
                  </div>
                </Show>
              );
            }}</For>
          </section>
        </Show>

        <Show when={galleryField && item[galleryField.name]}>
          <section>
            <Show
              when={props.galleryMode === "grid"}
              fallback={<ImageCarousel images={item[galleryField.name]} aspect="aspect-[16/9]" showThumbs={true} showCounter={true} autoplay={false} />}
            >
              <ImageGrid images={item[galleryField.name]} columns={props.galleryColumns} aspect="aspect-[4/3]" />
            </Show>
          </section>
        </Show>

        <Show when={props.enableComments}>
          <div class="w-full max-w-3xl"><CommentsBlock entity={props.entity} item={item} /></div>
        </Show>
      </div>
    </article>
  );
}

function DetailGallery(props: Shared) {
  const item = props.item;
  const coverField = firstField(props.fields, (f) => f.element === "image_input" && !f.multiple);
  const galleryField = firstField(props.fields, (f) => f.element === "image_input" && f.multiple);
  const descField = descFieldOf(props.fields);
  const tags: string[] = Array.isArray(item.tags) ? item.tags : [];

  const sections = (() => {
    const out: { title: string | null; fields: any[] }[] = [];
    let current = { title: null, fields: [] };
    for (const f of props.fields) {
      if (f.element === "_section") {
        if (current.fields.length) out.push(current);
        current = { title: f.label, fields: [] };
        continue;
      }
      if (f.element === "image_input") continue;
      if (f.element === "markdown_input" && f.name === (descField?.name || "")) continue;
      if (f.hidden || SKIP_FIELDS.has(f.name)) continue;
      if (item[f.name] == null || item[f.name] === "") continue;
      current.fields.push(f);
    }
    if (current.fields.length) out.push(current);
    return out;
  })();

  const images = galleryField && item[galleryField.name]?.length ? item[galleryField.name] : (coverField ? item[coverField.name] : null);

  return (
    <article class="min-h-section-min w-full animate-fade-in-up">
      <div class="mx-auto flex max-w-5xl flex-col gap-10 px-4 py-12">
        <BackLink shared={props} class="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground" />

        <header class="grid grid-cols-1 items-start gap-8 md:grid-cols-[1.2fr_1fr]">
          <Show when={galleryField || coverField} fallback={<div />}>
            <div>
              <ImageCarousel images={images} aspect="aspect-[16/10]" showThumbs={true} showCounter={true} autoplay={false} />
            </div>
          </Show>

          <div class="flex flex-col gap-4">
            <Show when={item.featured}>
              <span class="w-fit rounded-md bg-primary px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary-foreground">{__("Featured")}</span>
            </Show>
            <h1 class="text-3xl font-medium leading-tight md:text-4xl">{item.title || item.name}</h1>
            <Show when={item.summary}><p class="text-base leading-relaxed text-muted-foreground">{item.summary}</p></Show>
            <Tags tags={tags} class="mt-2" />
          </div>
        </header>

        <Show when={descField && item[descField.name]}>
          <section class="prose-container"><MarkdownPreview source={item[descField.name]} /></section>
        </Show>

        <For each={sections}>{(sec) => (
          <section class="flex flex-col gap-4">
            <Show when={sec.title}><h2 class="border-b pb-2 text-lg font-medium">{sec.title}</h2></Show>
            <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
              <For each={sec.fields}>{(f) => {
                const display = formatValue(f, item[f.name]);
                return (
                  <Show when={display}>
                    <div class="flex items-center gap-2 text-sm">
                      <span class="text-muted-foreground">{f.label || f.name}:</span>
                      <span>{display}</span>
                    </div>
                  </Show>
                );
              }}</For>
            </div>
          </section>
        )}</For>

        <Show when={props.enableComments}><CommentsBlock entity={props.entity} item={item} /></Show>
      </div>
    </article>
  );
}
