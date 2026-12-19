import { useLocation } from "react-router";
import { ChevronRightIcon } from "lucide-react";
import { Link } from "@link";
import { cn } from "@cn/lib/utils";
import { canOn } from "@context/permissions";
import { useWorkspace } from "@workspace/workspace-context";
import { __ } from "@global/i18n";
import { useDeskContext } from "@workspace/desk/src/desk-context";

/*
 * Desk trail (breadcrumbs): app › module › … — shown in the desk top bar
 * (DeskTrail, in workspace/desk/src/top-nav) from lg, where the sidebar is
 * fixed; below it, as a small label over the title (TrailEyebrow).
 *
 * It is worked out from data both sides have (the active document, the menu,
 * the route, the desk context), so the server's HTML already carries it. The
 * document doesn't send it up to the bar: that needs a portal, and portals
 * don't exist on the server.
 */

const APP_HOME = "App Home";

/** The app's entry point: its home Desk Page, else the generic App Home (same as the desk sidebar). */
const appHomePath = (app?) => app.home
  ? `/desk/${app.home}/view`
  : `/desk/${APP_HOME}/view?app=${encodeURIComponent(app.name)}`;

/** "my_module" → "My module": submodules come by name. */
const humanize = (name?) => {
  const s = String(name || "").replace(/[-_]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** The app and menu module owning a module name (a submodule hangs from its parent). */
function findModule(apps?, moduleName?) {
  if (!moduleName) return {};
  for (const app of apps) {
    for (const module of app.modules || []) {
      if (module.link === moduleName) return { app, module };
      if ((module.submodules || []).includes(moduleName)) return { app, module, sub: moduleName };
    }
  }
  return {};
}

/** Short app name for the trail: its description when short, else the rail label (name). */
const appCrumbLabel = (app?) => {
  const description = __(app.description || "");
  return description && description.length <= 24 ? description : humanize(app.name);
};

const appCrumb = (app?) => ({ app: true, label: appCrumbLabel(app), title: __(app.description || humanize(app.name)), to: appHomePath(app) });

/**
 * An app's home — its own Desk Page, or the generic App Home (`?app=`) —
 * sits right under the app: app › Home. Null for any other document.
 */
function homeCrumbs(apps?, Document?, search = "") {
  const name = Document?.Entity?.name;
  if (!name) return null;
  const fromQuery = name === APP_HOME ? new URLSearchParams(search).get("app") : null;
  const app = (fromQuery && apps.find((a) => a.name === fromQuery)) || apps.find((a) => a.home === name);
  return app ? [appCrumb(app), { label: __("Home"), to: appHomePath(app) }] : null;
}

/**
 * Where a module crumb leads: same as its sidebar entry — the module's only
 * document when it holds one (`direct`), else the module page.
 */
const moduleTarget = (module?) => module.direct || `/desk/${encodeURIComponent(module.link)}`;

const moduleCrumbs = (apps?, moduleName?, { self = true }: Record<string, any> = {}) => {
  const { app, module, sub } = findModule(apps, moduleName);
  const crumbs = [];
  if (app) crumbs.push(appCrumb(app));
  if (module) {
    if (sub) {
      crumbs.push({ label: __(module.description || humanize(module.link)), to: moduleTarget(module) });
      if (self) crumbs.push({ label: __(humanize(sub)), to: `/desk/${encodeURIComponent(sub)}` });
    } else if (self) {
      crumbs.push({ label: __(module.description || humanize(module.link)), to: moduleTarget(module) });
    }
  } else if (moduleName && self) {
    crumbs.push({ label: __(humanize(moduleName)), to: `/desk/${encodeURIComponent(moduleName)}` });
  }
  return crumbs;
};

/**
 * Ancestors of a document in the desk context: its own app › module, or —
 * opened from another app (desk-context.ts) — that app and the module it was
 * opened from, so the user doesn't leave the app they are working in.
 */
const contextCrumbs = (apps?, context?, moduleName?) => {
  if (!context?.carried || !context.app) return moduleCrumbs(apps, moduleName);
  return context.module ? moduleCrumbs(apps, context.module) : [appCrumb(context.app)];
};

/**
 * Breadcrumbs: every ancestor on sm+; on phones only the closest one, after
 * "…" — the way back, with its destination written. The closest one reads as
 * the active section (where the page lives: the entity of a record); long
 * labels truncate with the full text on hover.
 */
function Breadcrumbs({ items, lead = false }: Record<string, any>) {
  if (!items.length) return null;
  const last = items.length - 1;
  return (
    <nav aria-label={__("Breadcrumb")} className="min-w-0">
      <ol className="flex min-w-0 flex-row items-center gap-1 text-sm text-muted-foreground">
        {/* After the top bar's app crumb. */}
        {lead && <li aria-hidden="true" className="flex shrink-0 items-center"><ChevronRightIcon className="size-3.5 opacity-60" /></li>}
        {items.length > 1 && (
          <li className="flex shrink-0 items-center gap-1 sm:hidden" aria-hidden="true">
            <span>…</span>
            <ChevronRightIcon className="size-3.5 opacity-60" />
          </li>
        )}
        {items.map((item, i) => (
          <li key={i} className={cn("flex min-w-0 items-center gap-1", i < last && "max-sm:hidden")}>
            <Link
              bare
              award={false}
              to={item.to}
              title={item.title || item.label}
              aria-current={i === last ? "location" : undefined}
              className={cn(
                "max-w-56 truncate rounded-sm hover:text-foreground hover:underline",
                i === last && "font-medium text-foreground"
              )}
            >
              {item.label}
            </Link>
            {i < last && <ChevronRightIcon className="size-3.5 shrink-0 opacity-60" />}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * The record behind a print (form if the user may edit it, else the read-only
 * view): the one it was printed for when it prints another record's document
 * (core/document/linked-records.ts).
 */
export function recordUrl(Document?) {
  const { Entity = {}, data = {}, name, printedFor } = Document;
  if (printedFor?.entity) return `/desk/${printedFor.entity}/update?name=${encodeURIComponent(printedFor.name)}`;
  const action = canOn(Entity.name, "update", data) ? "update" : "view";
  return `/desk/${Entity.name}/${action}?name=${encodeURIComponent(name)}`;
}

/**
 * Where the page sits: app › module › entity list (› record on its print).
 * Ancestors only — the page itself is the title.
 */
function documentCrumbs(Document?, apps?, search?, context?) {
  const contextName = ["create", "update"].includes(Document.meta?.action) ? "form" : Document.meta?.action;
  const { Entity = {}, name } = Document;
  const home = homeCrumbs(apps, Document, search);
  if (home) return home;
  if (Document.__MODULE__) {
    const moduleName = Document.__MODULE__.name || Document.__MODULE__;
    // The module itself closes the trail (active): the top bar already shows the app.
    return moduleCrumbs(apps, moduleName);
  }

  const crumbs = contextCrumbs(apps, context, Entity.module);
  // A print made for another record sits under that record.
  const owner = contextName === "print" && Document.printedFor?.entity ? Document.printedFor : null;
  if (["form", "view", "print"].includes(contextName) && Entity.name && !Entity.is_single) {
    const listOf = owner?.entity || Entity.name;
    crumbs.push({ label: __(listOf), to: `/desk/${listOf}/list` });
  }
  if (contextName === "print" && name) crumbs.push({ label: owner?.name || name, to: recordUrl(Document) });
  return crumbs;
}

/**
 * Trail of a document without a header (Page Builder pages, desk pages with
 * `hasHeader: false`): only the top bar shows where it sits — app › module ›
 * the document itself (active), or app › Home for an app's home.
 */
function pageCrumbs(Document?, apps?, search?, context?) {
  const { Entity = {} } = Document;
  if (!Entity.name) return [];
  return homeCrumbs(apps, Document, search) || [
    ...contextCrumbs(apps, context, Entity.module),
    { label: __(Entity.name), to: `/desk/${encodeURIComponent(Entity.name)}/view` },
  ];
}

/**
 * The trail of a document. `kind`: "document" (its header says what it is:
 * ancestors only), "page" (no header: the page closes it) or null (none).
 */
export function useTrail(Document?, kind?: "document" | "page" | null) {
  const { __META__ } = useWorkspace();
  const { search } = useLocation();
  const apps = Array.isArray(__META__?.menu_data) ? __META__.menu_data : [];
  const context = useDeskContext(apps.filter(app => app.modules?.length));
  if (!Document || !kind) return [];
  return (kind === "page" ? pageCrumbs : documentCrumbs)(Document, apps, search, context);
}

/** The top bar shows the app itself (its selector): the trail adds what follows. */
const afterApp = (items) => items.filter((item) => !item.app);

/**
 * The active document's trail in the desk top bar (always in view, no row of
 * its own) from lg up — the same breakpoint as the fixed sidebar; below it the
 * title carries it (TrailEyebrow), leaving the top bar to the app chip. Which
 * trail it has comes with its view (`trail`, set by AppSourceLoader).
 */
export function DeskTrail() {
  const { activeDocument } = useWorkspace();
  const items = afterApp(useTrail(activeDocument?.Document, activeDocument?.View?.trail));
  if (!items.length) return null;
  return <div className="min-w-0 max-lg:hidden"><Breadcrumbs items={items} lead /></div>;
}

/** A workspace without a desk top bar: the whole trail above the title. */
export function InlineTrail({ items }: Record<string, any>) {
  return items.length > 0 ? <div data-print-hide><Breadcrumbs items={items} /></div> : null;
}

/**
 * Below lg, in the desk: the trail as a small label over the title (module ›,
 * entity ›…) instead of a row of its own — the app is already in the top
 * bar's chip. The closest ancestor stays whole; earlier ones give way.
 */
export function TrailEyebrow({ items }: Record<string, any>) {
  const rest = afterApp(items);
  if (!rest.length) return null;
  const last = rest.length - 1;

  return (
    <nav aria-label={__("Breadcrumb")} data-print-hide className="min-w-0 lg:hidden">
      <ol className="flex min-w-0 flex-row items-center gap-0.5 text-xs leading-4 text-muted-foreground">
        {rest.map((item, i) => (
          <li key={i} className={cn("flex min-w-0 items-center gap-0.5", i === last && "shrink-0 max-w-[75%]")}>
            <Link bare award={false} to={item.to} title={item.title || item.label} className="truncate hover:text-foreground hover:underline">
              {item.label}
            </Link>
            <ChevronRightIcon className="size-3 shrink-0 opacity-60" />
          </li>
        ))}
      </ol>
    </nav>
  );
}
