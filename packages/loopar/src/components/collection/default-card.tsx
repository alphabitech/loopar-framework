import { For, Show } from "solid-js";
import fileManager from "@@file/file-manager";
import { Link } from "@link";
import { __ } from "@global/i18n";
import { formatDate } from "@global/format";

type CardProps = {
  item: Record<string, any>;
  fields?: any[];
  variant?: string;
  collectionSlug?: string;
  hideBadges?: boolean;
  detailPath?: string;
};

/** A collection item as a card (default, compact, overlay) or a list row. */
export default function DefaultCard(props: CardProps) {
  const item = props.item || {};
  const fields = props.fields || [];
  const variant = props.variant || "default";
  const fieldsByName: Record<string, any> = {};
  for (const f of fields) fieldsByName[f.name] = f;

  const cover = (() => {
    const candidates = [];
    if (fieldsByName.cover_image) candidates.push("cover_image");
    for (const f of fields) {
      if (f.element === "image_input" && !f.multiple && !candidates.includes(f.name)) candidates.push(f.name);
    }
    for (const name of candidates) {
      const raw = item[name];
      if (!raw) continue;
      const hit = (fileManager.getMappedFiles(raw) || []).find((x) => x && x.src);
      if (hit) return hit;
    }
    return null;
  })();

  const title = item.title
    ?? item[fieldsByName.title?.name || ""]
    ?? item[firstField(fields, (f) => f.element === "input")?.name || ""]
    ?? item.name
    ?? "Untitled";

  const summary = item.summary ?? item[firstField(fields, (f) => f.element === "textarea")?.name || ""] ?? null;
  const tags: string[] = Array.isArray(item.tags) ? item.tags.slice(0, 3) : [];

  const dateField = firstField(fields, (f) => f.element === "date" || f.element === "date_time");
  const dateValue = dateField ? item[dateField.name] : null;
  const dateLabel = dateValue ? formatDate(dateValue, { month: "short", year: "numeric" }) : null;

  const badges: string[] = [];
  if (!props.hideBadges) {
    if (item.featured) badges.push("Featured");
    for (const f of fields) {
      if (f.element !== "switch" || !f.show_in_card || f.name === "featured") continue;
      if (item[f.name]) badges.push(f.label || f.name);
    }
  }

  const to = item.custom_url ? String(item.custom_url).trim() : (item.slug || item.name || "");
  const isExternal = /^https?:\/\//i.test(to);
  // Detail lives on the page holding the collection; `detailPath` points the
  // cards of a collection placed elsewhere (e.g. the home) to that page.
  const detailBase = String(props.detailPath || "").trim().replace(/\/+$/, "");
  const detailQuery = `collection?collection=${props.collectionSlug}&detailSlug=${item.slug}`;
  const detailTo = detailBase ? `${detailBase.startsWith("/") ? "" : "/"}${detailBase}/${detailQuery}` : detailQuery;
  const external = { notControlled: isExternal, _target: isExternal ? "_blank" : undefined, rel: isExternal ? "noopener noreferrer" : undefined };

  if (variant === "list") {
    const minutes = parseInt(item.reading_time, 10);
    return (
      <Link
        to={isExternal ? to : detailTo}
        bare
        {...external}
        class="group grid grid-cols-1 items-baseline gap-1 border-t border-border py-5 last:border-b sm:grid-cols-[6rem_1fr_auto] sm:gap-4"
      >
        <span class="whitespace-nowrap font-mono text-xs text-muted-foreground">{dateValue ? formatDate(dateValue, "medium") : ""}</span>
        <span class="flex min-w-0 flex-col gap-1">
          <span class="text-base font-medium leading-snug transition-colors group-hover:text-primary md:text-lg">{title}</span>
          <Show when={summary}><span class="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{summary}</span></Show>
          <Show when={minutes > 0}><span class="text-xs text-muted-foreground">{__("{0} min read", [minutes])}</span></Show>
        </span>
        <span class="hidden text-primary transition-transform group-hover:translate-x-1 sm:inline" aria-hidden="true">→</span>
      </Link>
    );
  }

  // "overlay": the cover fills the card and the title/summary sit on a dark
  // gradient, so the text is always light regardless of the theme.
  if (variant === "overlay") {
    return (
      <Link
        to={detailTo}
        bare
        {...external}
        class="group relative flex h-full min-h-80 flex-col justify-end overflow-hidden rounded-2xl border-2 border-border/70 bg-secondary shadow-md transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-2xl"
      >
        <Show when={cover}>
          <img src={cover.src} alt="" loading="lazy" class="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        </Show>
        <div class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/10" aria-hidden="true" />
        <div class="relative flex flex-col gap-2 p-6">
          <h3 class="text-xl font-bold leading-tight tracking-tight !text-white drop-shadow-sm">{title}</h3>
          <Show when={summary}><p class="line-clamp-3 text-sm leading-relaxed !text-white/85">{summary}</p></Show>
        </div>
      </Link>
    );
  }

  return (
    <Link
      to={detailTo}
      bare
      {...external}
      class="group flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground transition-shadow hover:shadow-lg"
    >
      <div class={`relative overflow-hidden bg-secondary ${variant === "compact" ? "aspect-[16/10]" : "aspect-[4/3]"}`}>
        <Show
          when={cover}
          fallback={<div class="flex h-full w-full items-center justify-center text-xs text-muted-foreground opacity-60">{__("No cover")}</div>}
        >
          <img src={cover.src} alt={cover.name || title} loading="lazy" class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        </Show>
        <Show when={badges.length > 0}>
          <div class="absolute left-2 top-2 flex flex-wrap gap-1">
            <For each={badges}>{(b) => (
              <span class="rounded-md bg-primary px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary-foreground">{b}</span>
            )}</For>
          </div>
        </Show>
      </div>

      <div class="flex flex-1 flex-col gap-2 p-4">
        <div class="flex items-start justify-between gap-3">
          <h3 class="line-clamp-2 text-base font-medium leading-tight">{title}</h3>
          <Show when={dateLabel}><span class="mt-0.5 whitespace-nowrap text-xs text-muted-foreground">{dateLabel}</span></Show>
        </div>
        <Show when={summary}><p class="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{summary}</p></Show>
        <Show when={tags.length > 0}>
          <div class="mt-auto flex flex-wrap gap-1.5 pt-2">
            <For each={tags}>{(t) => <span class="rounded-md bg-secondary/60 px-2 py-0.5 text-xs text-secondary-foreground">#{t}</span>}</For>
          </div>
        </Show>
      </div>
    </Link>
  );
}

function firstField(fields?, predicate?) {
  for (const f of fields || []) {
    if (predicate(f)) return f;
  }
  return null;
}
