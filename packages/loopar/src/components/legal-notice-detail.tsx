import { createEffect, createSignal, Match, Show, Switch } from "solid-js";
import { loopar } from "loopar";
import { Loader2 } from "@@tools/icons";
import { Preview as MarkdownPreview } from "./markdown/preview.tsx";
import { formatDate } from "@global/format";

function fmtDate(value?) {
  if (!value) return null;
  return formatDate(String(value).slice(0, 10), "long");
}

/**
 * Detail of a Legal Notice (Privacy Notice, Terms of Use…): a single reading
 * column with its dates, as legal texts are read, not browsed.
 */
export default function LegalNoticeDetail(props: { slug?: string; app?: string; entity?: string; preloadedItem?: any; notFoundMessage?: string }) {
  const [item, setItem] = createSignal<any>(props.preloadedItem ?? null, { ownedWrite: true });
  const [loading, setLoading] = createSignal(!props.preloadedItem && !!props.slug, { ownedWrite: true });

  createEffect(
    () => ({ preloaded: props.preloadedItem, slug: props.slug, app: props.app, entity: props.entity }),
    ({ preloaded, slug, app, entity }) => {
      if (preloaded) { setItem(preloaded); setLoading(false); return; }
      if (!slug || !entity) { setLoading(false); return; }
      const query = { slug, ...(app ? { app: String(app).trim() } : {}) };
      loopar.call(entity, "publicView", { query, freeze: false })
        .then((res) => setItem(res?.name ? res : null))
        .catch(() => setItem(null))
        .finally(() => setLoading(false));
    },
  );

  const dates = () => [
    item()?.effective_date ? `Effective ${fmtDate(item().effective_date)}` : null,
    item()?.last_updated ? `Last updated ${fmtDate(item().last_updated)}` : null,
  ].filter(Boolean);

  return (
    <Switch>
      <Match when={loading()}>
        <article class="flex min-h-section-min w-full items-center justify-center" aria-busy="true">
          <Loader2 class="h-6 w-6 animate-spin text-muted-foreground opacity-70" />
        </article>
      </Match>
      <Match when={!item()}>
        <article class="min-h-section-min w-full">
          <p class="mx-auto max-w-3xl px-4 py-16 text-center text-sm text-muted-foreground">{props.notFoundMessage ?? "This notice is not available."}</p>
        </article>
      </Match>
      <Match when={true}>
        <article class="w-full animate-fade-in-up">
          <header class="mx-auto flex max-w-3xl flex-col gap-3 border-b px-4 pb-6 pt-12 sm:px-6 md:pt-16">
            <h1 class="text-3xl font-semibold leading-tight tracking-tight md:text-4xl">{item().title}</h1>
            <Show when={dates().length > 0}><p class="text-sm text-muted-foreground">{dates().join(" · ")}</p></Show>
            <Show when={item().summary}><p class="text-lg leading-relaxed text-muted-foreground">{item().summary}</p></Show>
          </header>
          <div class="mx-auto max-w-3xl px-4 py-10 sm:px-6 md:py-12">
            <Show when={item().description}>
              <div class="prose-container"><MarkdownPreview source={item().description} /></div>
            </Show>
          </div>
        </article>
      </Match>
    </Switch>
  );
}
