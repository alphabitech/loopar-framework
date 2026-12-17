import { createEffect, createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { loopar } from "loopar";
import fileManager from "@@file/file-manager";
import { ArrowLeftIcon, Loader2 } from "@@tools/icons";
import { Preview as MarkdownPreview } from "./markdown/preview.tsx";
import { __ } from "@global/i18n";

/**
 * Detail of a Service: what it is (summary, description), what it includes
 * and what it doesn't, and the service's own calls to action. Internal
 * fields (order, pricing model, icon…) are not shown.
 */
export default function ServiceDetail(props: Record<string, any>) {
  const backHref = () => props.backHref ?? ".";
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

  const cover = createMemo(() => {
    if (!item()?.cover_image) return null;
    return (fileManager.getMappedFiles(item().cover_image) || []).find((f) => f?.src) || null;
  });

  const back = (e?) => { if (props.onBack) props.onBack(backHref(), e); };
  const ctas = () => [
    item()?.cta_label && item()?.cta_url ? { label: item().cta_label, url: item().cta_url, primary: true } : null,
    item()?.cta_secondary_label && item()?.cta_secondary_url ? { label: item().cta_secondary_label, url: item().cta_secondary_url } : null,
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
          <p class="mx-auto max-w-3xl px-4 py-16 text-center text-sm text-muted-foreground">{props.notFoundMessage ?? "This service is not available."}</p>
        </article>
      </Match>
      <Match when={true}>
        <article class="w-full animate-fade-in-up">
          <header class="relative w-full overflow-hidden bg-primary text-primary-foreground">
            <Show when={cover()}>
              <img src={cover().src} alt="" loading="eager" class="absolute inset-0 h-full w-full object-cover opacity-25" />
            </Show>
            <div class="relative mx-auto flex max-w-5xl flex-col gap-4 px-4 py-14 sm:px-6 md:py-20">
              <a href={backHref()} onClick={back} class="inline-flex w-fit items-center gap-2 text-sm opacity-80 hover:opacity-100">
                <ArrowLeftIcon class="h-4 w-4" /> {props.backLabel ?? "Back"}
              </a>
              <Show when={item().category}><p class="text-xs uppercase tracking-wider opacity-80">{item().category}</p></Show>
              <h1 class="text-3xl font-semibold leading-tight text-inherit md:text-5xl">{item().title}</h1>
              <Show when={item().summary}><p class="max-w-3xl text-lg opacity-90 md:text-xl">{item().summary}</p></Show>
            </div>
          </header>

          <div class="mx-auto flex max-w-5xl flex-col gap-10 px-4 py-12 sm:px-6 md:py-16">
            <Show when={item().description}>
              <section class="prose-container max-w-3xl"><MarkdownPreview source={item().description} /></section>
            </Show>

            <Show when={item().deliverables || item().not_included}>
              <section class="grid grid-cols-1 gap-6 md:grid-cols-2">
                <Show when={item().deliverables}>
                  <div class="rounded-xl border bg-card p-6">
                    <h2 class="mb-3 text-lg font-semibold">{__("What it can include")}</h2>
                    <MarkdownPreview source={item().deliverables} />
                  </div>
                </Show>
                <Show when={item().not_included}>
                  <div class="rounded-xl border bg-card p-6">
                    <h2 class="mb-3 text-lg font-semibold">{__("Good to know")}</h2>
                    <MarkdownPreview source={item().not_included} />
                  </div>
                </Show>
              </section>
            </Show>

            <Show when={ctas().length}>
              <div class="flex flex-wrap gap-3">
                <For each={ctas()}>{(c) => (
                  <a
                    href={c.url}
                    class={c.primary
                      ? "inline-flex items-center rounded-lg bg-primary px-6 py-3 font-semibold text-primary-foreground"
                      : "inline-flex items-center rounded-lg border border-primary px-6 py-3 font-semibold text-primary"}
                  >
                    {c.label}
                  </a>
                )}</For>
              </div>
            </Show>
          </div>
        </article>
      </Match>
    </Switch>
  );
}
