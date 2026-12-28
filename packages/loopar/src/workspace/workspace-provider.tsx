import { useEffect, useState, useCallback, useMemo, useRef, useTransition } from "react"
import { loopar } from "loopar";
import { useLocation } from 'react-router';
import { useCookies } from "@services/cookie";
import { usePersist, usePersistContext } from "@services/persist-state";
import { documentLoaders } from "../document-loaders";
import { DocumentComponentsLoader } from "@loopar/components-loader";
import { ProgressiveLoad } from "@loopar/progressive-load";
import {useAuth} from "@context/permissions"
import Emitter from "@services/emitter/emitter";
import { LoopSocket } from "@services/realtime/LoopSocket";
import { navTrace } from "@@tools/router/nav-trace";
import { versionWatch } from "@@tools/version/version-watch";
import { leavesWorkspace } from "@global/router-utils";
import { WorkspaceNavContext, WorkspaceProviderContext } from "./workspace-context";

const CROSS_LOAD_KEY = "loopar:cross-workspace-load";

/**
 * The path this page was fully loaded for because it belonged to another
 * workspace, when the server answered it with this same page anyway: loading
 * it again would loop, so it goes on as a normal fetch.
 */
const keptPath = (() => {
  if (typeof window === "undefined") return null;
  try {
    const asked = sessionStorage.getItem(CROSS_LOAD_KEY);
    sessionStorage.removeItem(CROSS_LOAD_KEY);
    return asked === window.location.pathname ? asked : null;
  } catch { return null; }
})();

/** Loads `path` whole when it belongs to another workspace; false when it doesn't. */
function loadOtherWorkspace(path, search, current) {
  if (path === keptPath || !leavesWorkspace(path, current)) return false;
  try { sessionStorage.setItem(CROSS_LOAD_KEY, path); } catch { return false; /* no loop guard: don't risk it */ }
  navTrace("leave-workspace", { from: current, to: path + search });
  window.location.replace(path + search);
  return true;
}

/** How long a page requested ahead of a click is reused. */
const PREFETCH_TTL_MS = 10_000;

/**
 * Pages worth requesting before the click: website pages (the `web`
 * workspace only), same-site paths whose GET only reads. Anything that
 * sounds like it does something (logout, delete, export…) is never
 * requested early.
 */
const PREFETCH_NEVER = /(^|\/)(logout|login|signout|delete|remove|download|export|print|pdf|unsubscribe|verify|confirm|reset)(\/|$)/i;

function isPrefetchable(url?, workspace?) {
  if (workspace !== "web") return false;
  if (!url.startsWith("/") || url.startsWith("//") || url.includes("#")) return false;
  const path = url.split("?")[0];
  return !PREFETCH_NEVER.test(path) && !/^\/(api|assets|auth|desk|portal)(\/|$)/.test(path);
}

function takePrefetch(cache?, url?) {
  const hit = cache.get(url);
  return hit && Date.now() - hit.at < PREFETCH_TTL_MS ? hit.promise : null;
}

/** Read the current public session (JWT is httpOnly → ask the server). */
async function fetchSession() {
  try {
    const r = await fetch("/auth/me", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
      body: "{}",
    }).then((x) => x.json());
    return r?.logged ? r : null;
  } catch {
    return null;
  }
}



/** The record a view shows: its name, or the slug of a collection's item (`/services/collection?detailSlug=…`). */
const recordOf = (Document?) => Document?.name ?? Document?.__DETAIL_SLUG__;

/** The module a document belongs to (the sidebar and the app rail highlight it). */
function moduleOfDocument(Document?: Record<string, any> | null): string | null {
  if (!Document) return null;
  const entity: Record<string, any> = Document.Entity || {};
  const activeParentMenu = Document.activeParentMenu || entity?.name;
  return (activeParentMenu !== "Module" ? Document?.meta?.module || entity?.module : null) || null;
}

export function WorkspaceProvider({
  children,
  defaultTheme = "system",
  storageKey = "vite-ui-theme",
  sourceStorageKey = "vite-ui-theme-source",
  ...props
}: Record<string, any>) {
  const [storedTheme, setStoredTheme] = useCookies(storageKey);
  const [storedSource, setStoredSource] = useCookies(sourceStorageKey);

  const setTheme = useCallback((value?) => {
    setStoredTheme(value);
    setStoredSource("manual");
  }, [setStoredTheme, setStoredSource]);

  const __META__: Record<string, any> = props.__META__ || {}
  const __WORKSPACE_NAME__ = __META__.name || "desk"

  const [Documents, setDocuments] = useState(props.Documents || {});
  const [loaded, setLoaded] = useState(false);
  const [activePage, setActivePage] = useState(props.activePage || "");
  // From the active document right away (SSR and the first client render
  // agree): set only in the effect below, it was null on load, and the app
  // rail showed the stored app until it jumped to the document's own.
  const [activeModule, setActiveModule] = useState(() =>
    moduleOfDocument((Object.values(props.Documents || {}).find((d: any) => d?.active) as any)?.Document));
  const [refreshFlag, setRefreshFlag] = useState(false);
  const [isPending, startTransition] = useTransition();
  const {award} = useAuth();

  const [pathname, setPathname] = useState(
    props.pathname || (typeof window !== "undefined" ? window.location.pathname + window.location.search : "")
  );

  // Reactive session: seeded from SSR, refreshed in place on auth changes.
  const [user, setUser] = useState(__META__.user || null);

  // A secondary provider (modal mini-workspace) reuses render + navigation,
  // but only the PRIMARY touches global singletons (workspace bind, session,
  // socket, window.__user__).
  const primary = props.primary !== false;
  const onClose = props.onClose;
  // Modal-only: notifies the modal's opener that a form inside it saved a
  // document (BaseForm.save calls it with the document name). Same threading
  // path as onClose: EntryModal → App → here → View.
  const onSaved = props.onSaved;
  const seeded = Object.keys(props.Documents || {}).length > 0;

  // Singleton binds — only the provider knows the active workspace and
  // session, so only it pushes them into `loopar`.
  useEffect(() => {
    if (!primary) return;
    loopar._bindWorkspace(__WORKSPACE_NAME__);
  }, [__WORKSPACE_NAME__, primary]);

  useEffect(() => {
    if (!primary) return;
    loopar._bindSession(user);
  }, [user, primary]);
  useEffect(() => {
    if (!primary) return;
    const onAuthChanged = () => { fetchSession().then(setUser); };
    Emitter.on("auth:changed", onAuthChanged);
    return () => { Emitter.off("auth:changed", onAuthChanged); };
  }, [primary]);

  // Realtime: connect to this tenant's namespace (`__META__.site`); identity
  // comes from the httpOnly JWT. Without this call nothing ever connects and
  // useRealtime()'s onReady callbacks queue forever.
  useEffect(() => {
    if (!primary) return;
    const site = __META__.site;
    if (!site) return;
    LoopSocket.connect(site);
  }, [__META__.site, primary]);

  // useRealtime({ ignoreSelf }) compares payload.user vs window.__user__;
  // keep it in sync with the session.
  useEffect(() => {
    if (!primary) return;
    if (typeof window !== "undefined") {
      window.__user__ = user?.userId || user?.name || null;
    }
  }, [user, primary]);

  // Seeded with the server-rendered document: the first navigation on the same
  // path (a list search, paging) then fetches data only and keeps the view
  // mounted instead of swapping it for a fresh one (inputs lost their focus).
  const metaCacheRef = useRef(null);
  if (metaCacheRef.current === null) {
    metaCacheRef.current = {};
    for (const doc of Object.values(props.Documents || {})) {
      const instance = doc?.Document?.instance;
      if (instance && doc.key) metaCacheRef.current[instance] = { key: doc.key, name: recordOf(doc.Document), Document: doc.Document };
    }
  }
  const lastFetchedPath = useRef(null);
  const fetchIdRef = useRef(0);
  // Documents requested ahead of a click (link hover/focus/touch): url → { at, promise }.
  const prefetchRef = useRef(new Map<any, any>());
  const isInitialMount = useRef(true);

  const location = useLocation();
  useEffect(() => {
    // Only the primary follows the browser URL; a modal drives its pathname locally.
    if (!primary) return;
    const newPath = location.pathname + location.search;
    setPathname(newPath);
  }, [location.pathname, location.search, primary]);

  // Navigation for consumers: primary → the real URL/router; a modal advances
  // its own in-memory path, never touching the browser URL.
  const navigate = useCallback((to?, options?) => {
    if (primary) return loopar.navigate(to, options);
    setPathname(typeof to === "string" ? to : String(to ?? ""));
  }, [primary]);

  const memoizedActiveView = useMemo(() => {
    // `inModal` lets a View skip full-page behaviour (e.g. URL normalizing,
    // which from a modal would navigate the base page away).
    return Object.values(Documents)
      .filter(doc => doc.active)
      .map(doc => {
        const { View } = doc;
        // A document loaded by navigation fills in progressively; the one the
        // server rendered hydrates as rendered (see useMetaModule).
        return View && (
          <ProgressiveLoad.Provider value={!!doc.progressive} key={doc.key}>
            <View Document={doc.Document} inModal={!primary} onClose={onClose} onSaved={onSaved} />
          </ProgressiveLoad.Provider>
        );
      });
  }, [Documents, primary, onClose, onSaved]);

  const [openNav, setOpenNav] = usePersist(__WORKSPACE_NAME__, undefined, { scope: "workspace" });
  const ActiveView = useMemo(() => memoizedActiveView, [memoizedActiveView, refreshFlag]);

  const handleSetOpenNav = useCallback((newOpenNav?) => {
    setOpenNav(newOpenNav);
  }, [setOpenNav]);

  const handleToogleSidebarNav = useCallback(() => {
    setOpenNav(prev => !prev);
  }, [setOpenNav]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const detect = () =>
      window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

    if (!storedTheme || storedTheme === "system") {
      setStoredTheme(detect());
      setStoredSource("auto");
      return;
    }

    if (!storedSource) {
      setStoredSource("manual");
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (storedSource !== "auto") return;

    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e?) => setStoredTheme(e.matches ? "dark" : "light");

    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, [storedSource, setStoredTheme]);
  
  useEffect(() => {
    if (typeof window === "undefined") return;
    const resolved =
      storedTheme === "light" || storedTheme === "dark"
        ? storedTheme
        : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

    const root = window.document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(resolved);
  }, [storedTheme, pathname]);

  // A fetch is "current" while no newer navigation/refresh has started.
  // Checked AFTER every async step (fetch, then the lazy view import): a slow
  // chunk of an older document must never land on top of a newer one — that
  // rendered a previous page under the current URL.
  const isCurrentFetch = (fetchId?) => fetchId === undefined || fetchId === fetchIdRef.current;

  // One atomic swap: deactivate everything and activate `entry` in the SAME
  // state update (two separate transitions could interleave between
  // concurrent loads and leave two views active, or the wrong one).
  const activateDocument = useCallback((entry?) => {
    startTransition(() => {
      setDocuments(prevDocuments => {
        const next: Record<string, any> = {};
        // The same document again (same key: a list search, paging, a refresh)
        // updates its slot and keeps its View component, so React keeps the
        // view mounted (state, focus) instead of remounting it. The server-
        // rendered document sits under another map key with its own View.
        let slot = entry.key;
        for (const [k, doc] of Object.entries(prevDocuments)) {
          if (doc.key === entry.key) slot = k;
          next[k] = doc.active ? { ...doc, active: false } : doc;
        }
        const previous = prevDocuments[slot];
        next[slot] = { ...entry, ...(previous?.View ? { View: previous.View } : {}), active: true };
        return next;
      });
    });
  }, []);

  const goToErrorView = useCallback((e?, fetchId?) => {
    const Document = {
      key: "error-view",
      entryPoint: "error-view",
      data: {
        code: e.code || 404,
        title: e.title || "Source not found",
        message: e.message,
        description: e.message,
        ...(e.frame ? { frame: e.frame } : {}),
        ...(e.stack && typeof e.stack === "string" ? { stack: e.stack } : {}),
      }
    };

    documentLoaders().AppSourceLoader(Document).then((Module) => {
      if (!isCurrentFetch(fetchId)) return;
      navTrace('render-error', { code: Document.data.code, message: e.message });
      activateDocument({
        View: Module.default,
        key: Document.key,
        Document,
      });
    });
  }, [activateDocument]);

  const loadDocument = useCallback((__META__?, Module?) => {
    try {
      activateDocument({ View: Module.default, ...__META__, progressive: true });
    } catch (err) {
      goToErrorView(err);
    }
  }, [activateDocument, goToErrorView]);

  const setDocument = useCallback((r?, fetchId?, path?) => {
    const cache = metaCacheRef.current;
    let __META__: Record<string, any> = {};

    if (cache[r.instance]) {
      const cached = cache[r.instance];
      cached.Document = { ...cached.Document, ...r };
      // The meta is cached per view (path), the slot is per record: another
      // record of the same form (User A → User B, a renamed record) gets its
      // own slot, so its form mounts with its values instead of keeping the
      // previous record's. The same record (refresh, list paging) keeps it.
      const record = recordOf(r);
      const key = record == null || record === cached.name ? cached.key : `${cached.key}:${record}`;
      __META__ = { ...cached, key };
    } else {
      __META__ = {
        key: r.key,
        name: recordOf(r),
        Document: r,
      }
      cache[r.instance] = __META__
    }

    // Only the view's code is awaited: its elements load as they render, so the
    // page fills in top to bottom instead of waiting for all of them.
    documentLoaders().AppSourceLoader(__META__.Document).then((Module) => {
      if (!isCurrentFetch(fetchId)) {
        navTrace('stale-document-dropped', { path, key: __META__.key });
        return;
      }
      navTrace('render', { path, key: __META__.key, entity: __META__.Document?.Entity?.name });
      loadDocument(__META__, Module);
    }).catch(e => goToErrorView(e, fetchId));
  }, [loadDocument, goToErrorView]);

  // Transient server states (tenant restarting / re-initializing, app being
  // (re)installed) answer 502/503/504: retry the SAME navigation quietly a few
  // times before showing the error view. Never retries over a newer navigation.
  const RETRYABLE = [502, 503, 504];
  const MAX_RETRIES = 6;

  const fetchDocument = useCallback((url?, { attempt = 0, forceMeta = false, freeze }: Record<string, any> = {}) => {
    // Works off the path string alone (router location for the base,
    // in-memory path for a modal) — one code path, no second <Router>.
    const raw = String(url ?? '');
    if (raw.includes('#')) return Promise.resolve();

    const [rawPath, rawSearch = ''] = raw.split('?');
    const targetPath = rawPath || '/';
    const targetSearch = rawSearch ? `?${rawSearch}` : '';

    // A route of another workspace is another page: load it whole. Fetched as
    // a document of THIS workspace, the server looked for it among this one's
    // pages (404). Links and loopar.navigate() already do it themselves; this
    // covers what reaches the router directly (back/forward).
    if (primary && loadOtherWorkspace(targetPath, targetSearch, __WORKSPACE_NAME__)) {
      return new Promise(() => {}); // page is unloading
    }

    // A newer build is live: this navigation is the safe moment to load it.
    // Full page load (drafts are flushed first by versionWatch.reload) instead
    // of rendering new server meta with the old client bundle. The base page
    // only — a modal's in-memory navigation must not move the whole page.
    if (primary && versionWatch.isOutdated) {
      versionWatch.reload(targetPath + targetSearch, "update");
      return new Promise(() => {}); // page is unloading
    }

    const currentFetchId = ++fetchIdRef.current;
    const preloadedMeta = !forceMeta && !!metaCacheRef.current[loopar.utils.urlInstance({ pathname: targetPath })];

    // The ONLY request that names a workspace (as a parameter) — RPCs never send one.
    const queryParams = Object.fromEntries(new URLSearchParams(targetSearch));

    // A response requested on hover is this navigation's, if still fresh. The
    // rest of the prefetched pages belong to the page being left.
    const prefetched = attempt === 0 && !forceMeta ? takePrefetch(prefetchRef.current, raw) : null;
    prefetchRef.current.clear();

    return new Promise<void>((resolve) => {
      const request = (handlers?) => loopar.fetchDocument(targetPath, {
        workspace: __WORKSPACE_NAME__,
        query: { ...queryParams, preloaded: preloadedMeta },
        // A background refresh (loopar.refresh({ freeze: false })) shows no overlay.
        ...(freeze === false ? { freeze: false } : {}),
        // The error view below is the UI for a failed navigation — no toast.
        notifyError: false,
        ...handlers,
      });

      const handlers = {
        success: r => {
          if (currentFetchId !== fetchIdRef.current) return resolve();

          // We asked for data only (meta cached) but the response carries no
          // meta we hold → ask once more for the full meta instead of
          // rendering a keyless/partial document.
          if (preloadedMeta && r && !r.key && !metaCacheRef.current[r.instance]) {
            navTrace('meta-cache-miss', { path: raw, instance: r.instance });
            return resolve(fetchDocument(url, { attempt, forceMeta: true, freeze }) as Promise<any>);
          }

          lastFetchedPath.current = raw;
          setDocument(r, currentFetchId, raw);
          resolve();
        },
        error: e => {
          if (currentFetchId !== fetchIdRef.current) return resolve();

          const code = Number(e?.code || e?.status);
          if (RETRYABLE.includes(code) && attempt < MAX_RETRIES) {
            const delay = Math.min(500 * 2 ** attempt, 4000);
            navTrace('retry', { path: raw, code, attempt: attempt + 1, delay });
            setTimeout(() => {
              // A newer navigation started meanwhile → it owns the view now.
              if (currentFetchId !== fetchIdRef.current) return resolve();
              resolve(fetchDocument(url, { attempt: attempt + 1, forceMeta, freeze }) as Promise<any>);
            }, delay);
            return;
          }

          // Retries exhausted and the server says a full page load would go
          // to a system page (pending update): go there, remembering where we
          // were, instead of leaving an error view under the current URL.
          if (RETRYABLE.includes(code) && typeof e?.requires === 'string' && primary) {
            const here = window.location.pathname + window.location.search;
            const dest = `${e.requires}?redirect=${encodeURIComponent(here)}`;
            navTrace('system-detour', { path: raw, to: dest });
            window.location.replace(dest);
            return resolve();
          }

          lastFetchedPath.current = raw;
          goToErrorView(e, currentFetchId);
          resolve();
        }
      };

      if (!prefetched) return request(handlers);
      navTrace('prefetch-hit', { path: raw });
      // A failed prefetch says nothing about now: ask again.
      prefetched.then(res => (res.ok ? handlers.success(res.data) : request(handlers)));
    });
  }, [setDocument, goToErrorView, __WORKSPACE_NAME__, primary]);

  /**
   * Request a page before it is clicked (link hover, focus, touch), so the
   * click finds the document — and the code of its view — already here. Same
   * request a navigation makes; kept PREFETCH_TTL_MS, then asked again.
   */
  const prefetch = useCallback((url?) => {
    if (!primary || versionWatch.isOutdated) return;
    const raw = String(url ?? '');
    if (!isPrefetchable(raw, __WORKSPACE_NAME__) || raw === pathname) return;
    const [rawPath, rawSearch = ''] = raw.split('?');
    if (leavesWorkspace(rawPath, __WORKSPACE_NAME__)) return;

    const cache = prefetchRef.current;
    const hit = cache.get(raw);
    if (hit && Date.now() - hit.at < PREFETCH_TTL_MS) return;

    const meta = metaCacheRef.current;
    const preloadedMeta = !!meta[loopar.utils.urlInstance({ pathname: rawPath })];
    const promise = new Promise((resolve) => {
      loopar.fetchDocument(rawPath, {
        workspace: __WORKSPACE_NAME__,
        query: { ...Object.fromEntries(new URLSearchParams(rawSearch)), preloaded: preloadedMeta },
        freeze: false,
        notifyError: false,
        // A prefetch never moves the page or shows anything: a redirect,
        // toast or refresh in the answer is left for the click to act on.
        silent: true,
        success: r => {
          if (!r || r.redirect || r.refresh) return resolve({ ok: false });
          resolve({ ok: true, data: r });
          // Download the view's code too; nothing is rendered or cached here.
          const known = r?.instance && meta[r.instance];
          const warm = known ? { ...known, Document: { ...known.Document, ...r } } : { key: r?.key, Document: r };
          if (warm.key) Promise.all([documentLoaders().AppSourceLoader(warm.Document), DocumentComponentsLoader(warm)]).catch(() => {});
        },
        error: () => resolve({ ok: false }),
      });
    });
    cache.set(raw, { at: Date.now(), promise });
  }, [primary, pathname, __WORKSPACE_NAME__]);

  /**
   * Re-fetch the active document. force:true clears the meta cache so the
   * server returns full meta — fields, permissions, actions (`loopar.reload()`);
   * default keeps it and gets lightweight data + shallow merge (`loopar.refresh()`).
   */
  const refresh = useCallback((opts: Record<string, any> = {}) => {
    prefetchRef.current.clear();
    if (opts.force) metaCacheRef.current = {};
    fetchDocument(pathname, { freeze: opts.freeze }).then(() => {
      setRefreshFlag(prev => !prev);
    });
  }, [pathname, fetchDocument]);

  // The active entry: its Document and the View that renders it.
  const activeDocument = useMemo(() => Object.values(Documents).find(doc => doc.active) || null, [Documents]);
  const getActiveDocument = useCallback(() => activeDocument?.Document, [activeDocument]);

  // Persisted UI state belongs to the active entity (its list view, designer
  // mode, panels…): another entity starts from the defaults. Named while
  // rendering, before the documents below read their state (SSR included).
  // A website's pages have no entity of their own: the page is the context.
  const activeEntity = getActiveDocument()?.Entity?.name || null;
  usePersistContext(__WORKSPACE_NAME__ === "web" ? pathname : activeEntity);

  const getActiveParentMenu = useCallback(() => {
    const Document = getActiveDocument();
    return Document?.activeParentMenu || Document?.Entity?.name;
  }, [getActiveDocument]);

  // Until hydrated, the theme must be the server's (no cookie → "dark", see
  // WorkspaceController.render): reading the system preference in the first
  // client render mismatched the server HTML. The mount effect above then
  // stores the detected theme.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  const getTheme = useCallback(() => {
    if (storedTheme === "light" || storedTheme === "dark") return storedTheme;

    const cookieTheme = loopar.cookie.get(storageKey);
    if (cookieTheme === "light" || cookieTheme === "dark") return cookieTheme;

    if (hydrated) {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return "dark";
  }, [storedTheme, storageKey, hydrated]);

  useEffect(() => {
    setTimeout(() => {
      setLoaded(true);
    }, 100);
    
    if (!lastFetchedPath.current && seeded) {
      lastFetchedPath.current = pathname;
    }
  }, []);

  useEffect(() => {
    if (!loaded) return;

    if (isInitialMount.current) {
      isInitialMount.current = false;
      if (seeded) return;   // not seeded (modal) → fall through and fetch the initial path
    }

    if (lastFetchedPath.current === pathname) return;

    fetchDocument(pathname);

    if (__WORKSPACE_NAME__ === "web") {
      setOpenNav(false);
    }
  }, [pathname, loaded, fetchDocument, __WORKSPACE_NAME__]);

  useEffect(() => {
    const Document = getActiveDocument();
    if (!Document) return;

    const entity: Record<string, any> = Document.Entity || {};
    const activeParentMenu = Document.activeParentMenu || entity?.name;
    const moduleName = moduleOfDocument(Document);

    if (activeParentMenu) {
      const activeDocumentName = entity?.name;
      if (activeDocumentName && activeDocumentName !== activePage) {
        setActivePage(activeDocumentName);
      }
    }

    setActiveModule(moduleName);
  }, [ActiveView, getActiveDocument, activePage]);

  const value = useMemo(() => ({
    theme: getTheme(),
    __META__,
    setTheme,
    setOpenNav: handleSetOpenNav,
    toogleSidebarNav: handleToogleSidebarNav,
    menuItems: props.menuItems,
    activeParentMenu: getActiveParentMenu(),
    ENVIRONMENT: __META__.environment || props.ENVIRONMENT,
    ActiveView,
    activeDocument,
    activePage,
    activeModule,
    refresh,
    isPending,
    workspace: __WORKSPACE_NAME__,
    pathname,
    award,
    user,
    navigate,
    prefetch,
    isModal: !primary,
    onClose
  }), [
    getTheme,
    __META__,
    setTheme,
    handleSetOpenNav,
    handleToogleSidebarNav,
    props.menuItems,
    getActiveParentMenu,
    ActiveView,
    activeDocument,
    activePage,
    activeModule,
    refresh,
    isPending,
    pathname,
    award,
    user,
    prefetch
  ]);

  return (
    <WorkspaceProviderContext.Provider value={value}>
      <WorkspaceNavContext.Provider value={openNav}>
        {children}
      </WorkspaceNavContext.Provider>
    </WorkspaceProviderContext.Provider>
  )
}
