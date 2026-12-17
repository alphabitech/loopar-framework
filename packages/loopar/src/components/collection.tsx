import { createEffect, createMemo, createSignal, For, Show, untrack } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { withRoot } from "./base/with-root.tsx";
import { loopar } from "loopar";
import { ChevronLeftIcon, ChevronRightIcon, Loader2 } from "@@tools/icons";
import DefaultCard from "./collection/default-card.tsx";
import { __ } from "@global/i18n";
import { entityPicker } from "./base/entity-pickers.ts";

// By name without extension: a card may be .jsx or .tsx.
const cardModules = Object.fromEntries(
  Object.entries(import.meta.glob("./*-card.{jsx,tsx}", { eager: true }))
    .map(([file, mod]) => [file.replace(/\.(jsx|tsx)$/, ""), mod])
);

function lookupCard(entityName?) {
  if (!entityName) return DefaultCard;
  const slug = String(entityName)
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
  return cardModules[`./${slug}-card`]?.default || DefaultCard;
}

function Spinner() {
  return (
    <div class="flex items-center justify-center py-16 text-muted-foreground" aria-busy="true" aria-live="polite">
      <Loader2 class="h-6 w-6 animate-spin opacity-70" />
    </div>
  );
}

function Pagination(props: { page: number; totalPages: number; onChange: (page: number) => void }) {
  const pages = createMemo(() => {
    const out: number[] = [];
    const push = (p: number) => { if (!out.includes(p)) out.push(p); };
    push(1);
    for (let p = props.page - 1; p <= props.page + 1; p++) {
      if (p > 1 && p < props.totalPages) push(p);
    }
    push(props.totalPages);
    const withGaps: (number | string)[] = [];
    for (let i = 0; i < out.length; i++) {
      withGaps.push(out[i]);
      if (i < out.length - 1 && out[i + 1] - out[i] > 1) withGaps.push("…");
    }
    return withGaps;
  });

  const btn = (active: boolean) =>
    `min-w-9 h-9 px-3 rounded-md text-sm transition-colors ${
      active ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground hover:bg-primary/10"
    }`;

  return (
    <Show when={props.totalPages > 1}>
      <div class="mt-8 flex items-center justify-center gap-1">
        <button type="button" onClick={() => props.onChange(Math.max(1, props.page - 1))} disabled={props.page <= 1} class={`${btn(false)} disabled:cursor-not-allowed disabled:opacity-40`} aria-label={__("Previous page")}>
          <ChevronLeftIcon class="inline h-4 w-4" />
        </button>
        <For each={pages()}>{(p) => (
          <Show when={p !== "…"} fallback={<span class="px-2 text-muted-foreground">…</span>}>
            <button type="button" onClick={() => props.onChange(p as number)} class={btn(p === props.page)}>{p}</button>
          </Show>
        )}</For>
        <button type="button" onClick={() => props.onChange(Math.min(props.totalPages, props.page + 1))} disabled={props.page >= props.totalPages} class={`${btn(false)} disabled:cursor-not-allowed disabled:opacity-40`} aria-label={__("Next page")}>
          <ChevronRightIcon class="inline h-4 w-4" />
        </button>
      </div>
    </Show>
  );
}

const GRID_COLS = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
};

/**
 * Collection: the public records of an entity (`publicList`), as cards
 * (`<entity>-card` when the app ships one), paged. The first page comes with
 * the page (SSR); changing the page fetches.
 */
function Collection(props: { data?: Record<string, any> }) {
  const data = (): Record<string, any> => props.data || {};
  const entityName = () => (data().options ? String(data().options).trim() : null);
  const Card = createMemo(() => lookupCard(entityName()));
  const preloaded = untrack(() => data().preloaded);

  const pageSize = () => Math.max(1, Math.min(48, parseInt(data().page_size ?? 12, 10) || 12));
  const cols = () => Math.max(1, Math.min(4, parseInt(data().columns ?? 3, 10) || 3));
  const variant = () => data().card_variant || "default";

  const [page, setPage] = createSignal(preloaded?.page || 1, { ownedWrite: true });
  const [items, setItems] = createSignal<any[]>(preloaded?.items || [], { ownedWrite: true });
  const [totalPages, setTotalPages] = createSignal(preloaded?.total_pages || 1, { ownedWrite: true });
  const [loading, setLoading] = createSignal(!preloaded, { ownedWrite: true });
  const [refetching, setRefetching] = createSignal(false, { ownedWrite: true });
  const [error, setError] = createSignal(preloaded?.error || "", { ownedWrite: true });
  const schemaFields = preloaded?.fields || [];

  const query = createMemo(() => {
    const d = data();
    const q: Record<string, string> = { page: String(page()), page_size: String(pageSize()) };
    if (d.app) q.app = String(d.app).trim();
    if (d.featured_only) q.featured_only = "1";
    else if (d.exclude_featured) q.exclude_featured = "1";
    if (d.category) q.category = String(d.category).trim();
    if (d.tag) q.tag = String(d.tag).trim();
    return q;
  });

  const load = async (name: string, q: Record<string, string>, asRefetch: boolean) => {
    if (asRefetch) setRefetching(true);
    else setLoading(true);
    setError("");
    try {
      const res = await loopar.call(name, "publicList", { query: q, freeze: false });
      setItems(Array.isArray(res?.items) ? res.items : []);
      setTotalPages(Math.max(1, parseInt(res?.total_pages, 10) || 1));
    } catch (e) {
      console.error(`Collection<${name}> load error:`, e);
      setError(e?.message || "Could not load items.");
      if (!asRefetch) setItems([]);
      setTotalPages(1);
    } finally {
      setLoading(false);
      setRefetching(false);
    }
  };

  // The preloaded page is used as it came; any change after that fetches.
  let first = true;
  createEffect(
    () => [entityName(), JSON.stringify(query())] as const,
    ([name]) => {
      if (!name) return;
      if (first) {
        first = false;
        if (preloaded && !preloaded.error && page() === (preloaded.page || 1)) return;
        load(name, query(), false);
        return;
      }
      load(name, query(), true);
    },
  );

  return (
    <Show
      when={entityName()}
      fallback={
        <section class="min-h-section-min w-full px-4 py-12">
          <div class="mx-auto max-w-3xl text-center text-sm text-muted-foreground">
            {__("Collection has no entity configured. Set the")} <code>options</code> {__("field.")}
          </div>
        </section>
      }
    >
      <section class={variant() === "list" ? "w-full" : "min-h-section-min w-full px-4 py-12"}>
        <div class={variant() === "list" ? "flex flex-col gap-4" : "mx-auto flex max-w-6xl flex-col gap-8"}>
          <Show when={data().title || data().description}>
            <div class="text-center">
              <Show when={data().title}><h2 class="text-2xl font-medium md:text-3xl">{data().title}</h2></Show>
              <Show when={data().description}>
                <p class="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground">{data().description}</p>
              </Show>
            </div>
          </Show>

          <Show when={!loading()} fallback={<Spinner />}>
            <Show when={!error()} fallback={<div class="py-8 text-center text-sm text-destructive">{error()}</div>}>
              <Show
                when={items().length}
                fallback={<div class="py-12 text-center text-sm text-muted-foreground">{data().empty_message ?? "No items to show yet."}</div>}
              >
                <div
                  class={`${variant() === "list" ? "flex flex-col" : `grid ${GRID_COLS[cols()]} gap-5`} transition-opacity duration-200 ${
                    refetching() ? "pointer-events-none opacity-60" : "opacity-100"
                  }`}
                  aria-busy={refetching() ? "true" : undefined}
                >
                  <For each={items()}>{(item) => (
                    <Dynamic
                      component={Card()}
                      item={item}
                      fields={schemaFields}
                      variant={variant()}
                      detailPath={data().detail_path}
                      hideBadges={[true, 1, "1"].includes(data().hide_badges)}
                      collectionSlug={entityName()}
                    />
                  )}</For>
                </div>
                <Pagination page={page()} totalPages={totalPages()} onChange={setPage} />
              </Show>
            </Show>
          </Show>
        </div>
      </section>
    </Show>
  );
}

Collection.metaFields = () => {
  return [
    {
      group: "custom",
      elements: {
        options: {
          ...entityPicker(),
          data: {
            ...entityPicker().data,
            label: "Entity",
            placeholder: "Project / Service / BlogPost",
            description: "The backing entity to list (must have a publicList action).",
          },
        },
        app: {
          element: INPUT,
          data: {
            label: "App",
            placeholder: "Leave empty to use current app",
          },
        },
        title: { element: TEXTAREA, data: { label: "Title" } },
        description: { element: TEXTAREA, data: { label: "Description" } },
        page_size: { element: INPUT, data: { label: "Items per page", format: "int" } },
        columns: { element: INPUT, data: { label: "Columns (1–4)", format: "int" } },
        featured_only: { element: SWITCH, data: { label: "Featured only" } },
        exclude_featured: { element: SWITCH, data: { label: "Exclude featured", description: "Hide featured items (e.g. when another collection on the page already shows them)." } },
        category: {
          element: INPUT,
          data: {
            label: "Filter by category",
            placeholder: "Leave empty for all",
          },
        },
        tag: {
          element: INPUT,
          data: {
            label: "Filter by tag",
            placeholder: "Leave empty for all tags",
          },
        },
        card_variant: {
          element: SELECT,
          data: {
            label: "Card variant",
            options: "default\ncompact\noverlay\nlist",
            description: "Overlay: the cover fills the card with the title and summary on top.",
          },
        },
        detail_path: {
          element: INPUT,
          data: {
            label: "Detail page",
            placeholder: "/services",
            description: "Page that shows the item detail (the one holding the full collection). Set it when this collection sits on another page, such as the home.",
          },
        },
        hide_badges: {
          element: SWITCH,
          data: { label: "Hide badges", description: "Don't show the Featured badge (and other switch badges) on the cards." },
        },
        empty_message: {
          element: TEXTAREA,
          data: { label: "Empty state message" },
        },
      },
    },
  ];
};

export default withRoot(Collection);
