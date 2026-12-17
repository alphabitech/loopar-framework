import { createMemo, type Accessor } from "solid-js";
import { useLocation, useNavigationType } from "@@tools/router/location";
import { useWorkspace } from "@workspace/workspace-context";
import { usePersist } from "@services/persist-state";

/*
 * Desk context: the app (and module) the user is working in. Light on purpose:
 * the document trail (document/chrome/trail) imports it.
 *
 * The app follows where a link was clicked, not who owns the target: from
 * flooring's dashboard, opening a Quote (an erp entity) keeps flooring and its
 * module in the top bar, the sidebar and the breadcrumbs. The app changes only
 * on an explicit move: the launcher (an app's home), a dashboard, or a module
 * page of another app. A link opened fresh (new tab, pasted URL) lands in the
 * app that owns it; reload and back/forward restore the context the page had,
 * kept per path in the desk cookie (read during SSR, so the first render agrees).
 */

export const APP_HOME = "App Home";

const ACTIVE_APP = "desk-active-app";
const ACTIVE_MODULE = "desk-active-module";
/** The page the sidebar marks: the current one, or the one a carried page was opened from. */
const ACTIVE_FROM = "desk-active-from";
const CARRIED = "desk-carried";
/** Pages remembered with a carried context (the cookie stays small). */
const CARRIED_MAX = 10;

const PERSIST = { scope: "workspace" as const };

/** A module page of the app (a submodule counts as its parent's). */
export const ownsModule = (app?, name?) =>
  !!name && (app.modules || []).some(m => m.link === name || (m.submodules || []).includes(name));

/** The app lists the entity in one of its modules. */
const ownsEntity = (app?, name?) =>
  !!name && (app.modules || []).some(m => (m.routes || []).some(r => r.description === name));

export type DeskContext = {
  /** The app the user is working in. */
  app?: Record<string, any>;
  /** The module of that app the page hangs from in the trail (null: right under the app). */
  module?: string | null;
  /** True when the page belongs to another app and was opened from this one. */
  carried?: boolean;
  /** Carried pages: the page of this app it was opened from (its sidebar entry stays marked). */
  from?: string | null;
};

/**
 * The current desk context (a memo), computed alike wherever it is asked
 * (top bar, sidebar, trail). Read-only: useActiveApp (apps.tsx) persists it.
 */
export function useDeskContext(apps: Accessor<Record<string, any>[]>): Accessor<DeskContext & { here: string }> {
  const workspace = useWorkspace();
  const location = useLocation();
  const navigation = useNavigationType();
  const [stored] = usePersist(ACTIVE_APP, null, PERSIST);
  const [storedModule] = usePersist(ACTIVE_MODULE, null, PERSIST);
  const [storedFrom] = usePersist(ACTIVE_FROM, null, PERSIST);
  const [carried] = usePersist(CARRIED, {}, PERSIST);

  return createMemo(() => {
    const list = apps() || [];
    const { pathname, search } = location();
    const here = `${pathname}${search}`;
    const activeModule = workspace.activeModule;

    const segment = decodeURIComponent(pathname.split("/")[2] || "");
    const query = new URLSearchParams(search);
    const byName = (name?) => name ? list.find(a => a.name === name) : undefined;

    // Explicit moves into an app: its home (own Desk Page or App Home), a dashboard of it, one of its module pages.
    const dashboard = segment === "Dashboard" ? query.get("name") : null;
    const explicit = (segment === APP_HOME && byName(query.get("app")))
      || (dashboard && list.find(a => (a.dashboards || []).some(d => d.name === dashboard)))
      || (segment && list.find(a => a.home === segment || ownsModule(a, segment)));
    if (explicit) return { app: explicit, module: ownsModule(explicit, segment) ? segment : null, here };

    // The route first: while the next document loads, `activeModule` still names the
    // previous one's module. Desk home (no segment) belongs to no app.
    const owner = segment
      ? list.find(a => ownsEntity(a, segment)) || list.find(a => ownsModule(a, activeModule))
      : undefined;
    const current = byName(stored());

    // Reload, back/forward: the context this page had.
    const remembered = (carried() || {})[here];
    if (navigation() === "POP" && remembered && byName(remembered.app)) {
      return { app: byName(remembered.app), module: remembered.module || null, from: remembered.from || null, carried: true, here };
    }

    // A link followed inside the desk into another app's page: stay where the user was.
    if (navigation() !== "POP" && owner && current && owner !== current) {
      return { app: current, module: storedModule() || null, from: storedFrom() || null, carried: true, here };
    }

    const app = owner || current || list[0];
    return { app, module: owner && ownsModule(owner, activeModule) ? activeModule : null, here };
  }, {
    // Saving the context writes the persisted values it reads: an equal context
    // is the same one, so the save doesn't wake its readers again.
    equals: (a, b) => !!a && !!b && a.here === b.here && a.app === b.app && (a.module || null) === (b.module || null)
      && !!a.carried === !!b.carried && (a.from || null) === (b.from || null),
  });
}

/** Persists the context (the app, its module, the pages opened from another app): call the returned save after it changes. */
export function useSaveDeskContext(context: Accessor<DeskContext & { here: string }>) {
  const [stored, setStored] = usePersist(ACTIVE_APP, null, PERSIST);
  const [storedModule, setModule] = usePersist(ACTIVE_MODULE, null, PERSIST);
  const [storedFrom, setFrom] = usePersist(ACTIVE_FROM, null, PERSIST);
  const [pages, setPages] = usePersist(CARRIED, {}, PERSIST);
  return () => {
    const { app, module, carried, from, here } = context();
    if (!app) return;
    if (app.name !== stored()) setStored(app.name);
    if ((module || null) !== storedModule()) setModule(module || null);
    const anchor = carried ? from || null : here;
    if (anchor !== storedFrom()) setFrom(anchor);
    const map: Record<string, any> = pages() || {};
    const entry = map[here];
    if (carried) {
      if (entry?.app === app.name && (entry.module || null) === (module || null) && (entry.from || null) === (from || null)) return;
      const { [here]: _, ...rest } = map;
      const kept = Object.entries(rest).slice(-(CARRIED_MAX - 1));
      setPages({ ...Object.fromEntries(kept), [here]: { app: app.name, module: module || null, from: from || null } });
    } else if (entry) {
      const { [here]: _, ...rest } = map;
      setPages(rest);
    }
  };
}

/**
 * What the sidebar marks on a page of another app opened from this one: the
 * entry it was opened from (its page and module). Null on the app's own pages,
 * where the sidebar follows the current route.
 */
export function useSidebarAnchor(apps: Accessor<Record<string, any>[]>) {
  const context = useDeskContext(apps);
  return () => {
    const { carried, from, module } = context();
    if (!carried) return null;
    const url = new URL(from || "/desk", "http://x");
    return { pathname: url.pathname, search: url.search, module: module || null };
  };
}
