import { useEffect, useMemo, useState } from "react";
import { loopar } from "loopar";
import fileManager from "@@file/file-manager";
import { ArrowLeftIcon, ArrowRightIcon, Loader2 } from "lucide-react";
import { useLocation } from "react-router";
import { Link } from "@link";
import { Preview as MarkdownPreview } from "./markdown/preview.tsx";
import { __ } from "@global/i18n";

const MAX_RELATED = 6;

/** The page of another service, next to the one at `pathname` (`…/collection?…` or `…/<slug>`). */
const siblingPath = (pathname: string, entity: string, slug: string) => {
  const path = pathname.replace(/\/+$/, "");
  return path.endsWith("/collection")
    ? `${path}?collection=${encodeURIComponent(entity)}&detailSlug=${encodeURIComponent(slug)}`
    : `${path.slice(0, path.lastIndexOf("/"))}/${encodeURIComponent(slug)}`;
};

function Ctas({ ctas, className = "", block = false }: Record<string, any>) {
  if (!ctas.length) return null;
  const size = `inline-flex items-center justify-center text-center rounded-lg px-6 py-3 font-semibold transition-colors${block ? " w-full" : ""}`;
  return (
    <div className={`flex flex-wrap gap-3 ${className}`}>
      {ctas.map((c) => (
        <a
          key={c.url}
          href={c.url}
          className={`${size} ${c.primary
            ? "bg-primary text-primary-foreground hover:bg-primary/90"
            : "border border-primary text-primary hover:bg-primary/10"}`}
        >
          {c.label}
        </a>
      ))}
    </div>
  );
}

/**
 * Detail of a Service: a header with its name, summary and calls to action
 * beside its photo; then what it is, what it includes and what it doesn't,
 * with the calls to action and the site's other services at the side.
 * Internal fields (order, pricing model, icon…) are not shown.
 */
export default function ServiceDetail({ slug, app, entity, preloadedItem = null, backHref = ".", backLabel = "Back", onBack, notFoundMessage = "This service is not available." }: Record<string, any>) {
  const [item, setItem] = useState(preloadedItem);
  const [loading, setLoading] = useState(!preloadedItem && !!slug);

  useEffect(() => {
    if (preloadedItem) { setItem(preloadedItem); setLoading(false); return; }
    if (!slug || !entity) { setLoading(false); return; }
    const query = { slug, ...(app ? { app: String(app).trim() } : {}) };
    loopar.call(entity, "publicView", { query, freeze: false })
      .then((res) => setItem(res?.name ? res : null))
      .catch(() => setItem(null))
      .finally(() => setLoading(false));
  }, [preloadedItem, slug, app, entity]);

  // The site's other services: null until known, so their column keeps its place.
  const { pathname } = useLocation();
  const [others, setOthers] = useState<any[] | null>(null);
  const current = item?.slug;
  useEffect(() => {
    if (!current || !entity) return;
    let live = true;
    const query = { page_size: String(MAX_RELATED + 1), ...(app ? { app: String(app).trim() } : {}) };
    loopar.call(entity, "publicList", { query, freeze: false, notifyError: false })
      .then((res) => live && setOthers((res?.items || []).filter((s) => s.slug && s.slug !== current).slice(0, MAX_RELATED)))
      .catch(() => live && setOthers([]));
    return () => { live = false; };
  }, [current, entity, app]);

  const cover = useMemo(() => {
    if (!item?.cover_image) return null;
    return (fileManager.getMappedFiles(item.cover_image) || []).find((f) => f?.src) || null;
  }, [item]);

  if (loading) {
    return (
      <article className="w-full min-h-section-min flex items-center justify-center" aria-busy="true">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground opacity-70" />
      </article>
    );
  }

  if (!item) {
    return (
      <article className="w-full min-h-section-min">
        <p className="max-w-3xl mx-auto px-4 py-16 text-center text-sm text-muted-foreground">{notFoundMessage}</p>
      </article>
    );
  }

  const back = (e?) => { if (onBack) onBack(backHref, e); };
  const ctas = [
    item.cta_label && item.cta_url ? { label: item.cta_label, url: item.cta_url, primary: true } : null,
    item.cta_secondary_label && item.cta_secondary_url ? { label: item.cta_secondary_label, url: item.cta_secondary_url } : null,
  ].filter(Boolean);

  const aside = ctas.length > 0 || others === null || others.length > 0;

  return (
    <article className="w-full animate-fade-in-up">
      <header className="w-full border-b bg-secondary/25">
        <div className={`max-w-6xl mx-auto px-4 sm:px-6 py-10 md:py-16 grid grid-cols-1 gap-8 lg:gap-12 items-center ${cover ? "md:grid-cols-2" : ""}`}>
          <div className="flex flex-col gap-4 min-w-0">
            <a href={backHref} onClick={back} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors w-fit">
              <ArrowLeftIcon className="w-4 h-4" /> {backLabel}
            </a>
            {item.category ? <p className="text-xs font-semibold uppercase tracking-wider text-primary">{item.category}</p> : null}
            <h1 className="text-3xl md:text-4xl lg:text-5xl font-semibold leading-tight tracking-tight">{item.title}</h1>
            {item.summary ? <p className="text-lg text-muted-foreground leading-relaxed max-w-2xl">{item.summary}</p> : null}
            <Ctas ctas={ctas} className="mt-2" />
          </div>
          {cover ? (
            <div className="aspect-[4/3] w-full overflow-hidden rounded-2xl border bg-secondary shadow-lg">
              <img src={cover.src} alt={item.title || ""} loading="eager" className="w-full h-full object-cover" />
            </div>
          ) : null}
        </div>
      </header>

      <div className={`max-w-6xl mx-auto px-4 sm:px-6 py-12 md:py-16 grid grid-cols-1 gap-10 lg:gap-14 ${aside ? "lg:grid-cols-[minmax(0,1fr)_19rem]" : ""}`}>
        <div className="flex flex-col gap-10 min-w-0">
          {item.description ? (
            <section className="prose-container">
              <MarkdownPreview source={item.description} className="" />
            </section>
          ) : null}

          {(item.deliverables || item.not_included) ? (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {item.deliverables ? (
                <div className="rounded-xl border bg-card p-6">
                  <h2 className="text-lg font-semibold mb-3">{__("What it can include")}</h2>
                  <MarkdownPreview source={item.deliverables} />
                </div>
              ) : null}
              {item.not_included ? (
                <div className="rounded-xl border bg-card p-6">
                  <h2 className="text-lg font-semibold mb-3">{__("Good to know")}</h2>
                  <MarkdownPreview source={item.not_included} />
                </div>
              ) : null}
            </section>
          ) : null}
        </div>

        {aside ? (
          <aside className="min-w-0">
            <div className="flex flex-col gap-6 lg:sticky lg:top-28">
              {ctas.length ? (
                <div className="rounded-xl border bg-card p-6 flex flex-col gap-4">
                  <p className="text-lg font-semibold leading-snug">{item.title}</p>
                  {item.tagline ? <p className="text-sm text-muted-foreground leading-relaxed">{item.tagline}</p> : null}
                  <Ctas ctas={ctas} block />
                </div>
              ) : null}
              {others?.length ? (
                <nav aria-label={__("Other services")} className="rounded-xl border bg-card p-6">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">{__("Other services")}</p>
                  <ul className="flex flex-col divide-y">
                    {others.map((s) => (
                      <li key={s.slug}>
                        <Link bare award={false} to={siblingPath(pathname, entity, s.slug)} className="group flex items-center justify-between gap-3 py-3 text-sm font-medium hover:text-primary transition-colors">
                          <span className="min-w-0">{s.title}</span>
                          <ArrowRightIcon className="w-4 h-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transition-none" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              ) : null}
            </div>
          </aside>
        ) : null}
      </div>
    </article>
  );
}
