import { createEffect, createMemo, createSignal, For, onSettled, untrack } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { loopar } from "loopar";
import { useLocation } from "@@tools/router/location";
import { useCookies } from "@services/cookie";
import { usePersist, usePersistContext } from "@services/persist-state";
import PersistStateContext from "@services/persist-state/persist-state-context";
import { useContext } from "solid-js";
import { documentLoaders } from "../document-loaders";
import { DocumentComponentsLoader } from "@loopar/components-loader";
import { ProgressiveLoad } from "@loopar/progressive-load";
import {useAuth} from "@context/permissions"
import Emitter from "@services/emitter/emitter";
import { LoopSocket } from "@services/realtime/LoopSocket";
import { navTrace } from "@@tools/router/nav-trace";
import { versionWatch } from "@@tools/version/version-watch";
import { getWorkspaceName } from "@global/router-utils";
import { WorkspaceProviderContext } from "./workspace-context";

// Workspaces with their own shell and URL prefix.
const SHELL_WORKSPACES = ["desk", "portal", "kiosk"];
const CROSS_LOAD_KEY = "loopar:cross-workspace-load";

/**
 * True when `path` belongs to another workspace's shell. If the full load
 * lands right back here (the server kept this workspace for that URL), the
 * same target within a few seconds goes on as a normal fetch instead of
 * reloading in a loop.
 */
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

function leavesWorkspace(path?, current?) {
  const target = getWorkspaceName(path);
  if (target === current || !SHELL_WORKSPACES.includes(target)) return false;
  try {
    const [lastPath, at] = String(sessionStorage.getItem(CROSS_LOAD_KEY) || "").split("|");
    if (lastPath === path && Date.now() - Number(at) < 5000) return false;
    sessionStorage.setItem(CROSS_LOAD_KEY, `${path}|${Date.now()}`);
  } catch { /* storage blocked: the workspace check alone decides */ }
  return true;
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



/** The module a document belongs to (the sidebar and the app rail highlight it). */
function moduleOfDocument(Document?: Record<string, any> | null): string | null {
  if (!Document) return null;
  const entity: Record<string, any> = Document.Entity || {};
  const activeParentMenu = Document.activeParentMenu || entity?.name;
  return (activeParentMenu !== "Module" ? Document?.meta?.module || entity?.module : null) || null;
}

export function WorkspaceProvider(props: Record<string, any>) {
  const storageKey = props.storageKey ?? "vite-ui-theme";
  const sourceStorageKey = props.sourceStorageKey ?? "vite-ui-theme-source";
  const [storedTheme, setStoredTheme] = useCookies(storageKey);
  const [storedSource, setStoredSource] = useCookies(sourceStorageKey);

  const setTheme = (value?) => {
    setStoredTheme(value);
    setStoredSource("manual");
  };

  // Read once: a workspace provider serves one workspace for its whole life.
  const __META__: Record<string, any> = untrack(() => props.__META__) || {};
  const __WORKSPACE_NAME__ = __META__.name || "desk";
  const initialDocuments: Record<string, any> = untrack(() => props.Documents) || {};

  const [Documents, setDocuments] = createSignal<Record<string, any>>(initialDocuments);
  const [activePage, setActivePage] = createSignal(untrack(() => props.activePage) || "");
  // From the active document right away (SSR and the first client render
  // agree): the app rail shows the document's own app from the start.
  const [activeModule, setActiveModule] = createSignal(
    moduleOfDocument((Object.values(initialDocuments).find((d: any) => d?.active) as any)?.Document));
  const [isPending, setPending] = createSignal(false);
  const {award} = useAuth();

  // A secondary provider (modal mini-workspace) reuses render + navigation,
  // but only the PRIMARY touches global singletons (workspace bind, session,
  // socket, window.__user__).
  const primary = untrack(() => props.primary) !== false;
  const onClose = (...args) => props.onClose?.(...args);
  // Modal-only: notifies the modal's opener that a form inside it saved a
  // document (BaseForm.save calls it with the document name). Same threading
  // path as onClose: EntryModal → App → here → View.
  const onSaved = (...args) => props.onSaved?.(...args);
  const seeded = Object.keys(initialDocuments).length > 0;

  const location = primary ? useLocation() : null;
  const [localPath, setLocalPath] = createSignal(
    untrack(() => props.pathname) || (typeof window !== "undefined" ? window.location.pathname + window.location.search : "")
  );
  // Only the primary follows the browser URL; a modal drives its pathname locally.
  const pathname = createMemo(() => {
    if (!primary) return localPath();
    const l = location();
    return l.pathname + l.search;
  });

  // Reactive session: seeded from SSR, refreshed in place on auth changes.
  const [user, setUser] = createSignal(__META__.user || null);

  if (primary) {
    // Singleton binds — only the provider knows the active workspace and
    // session, so only it pushes them into `loopar`.
    loopar._bindWorkspace(__WORKSPACE_NAME__);
    createEffect(user, (u) => {
      loopar._bindSession(u);
      // useRealtime({ ignoreSelf }) compares payload.user vs window.__user__.
      if (typeof window !== "undefined") window.__user__ = u?.userId || u?.name || null;
    });

    onSettled(() => {
      const onAuthChanged = () => { fetchSession().then((u) => setUser(u)); };
      Emitter.on("auth:changed", onAuthChanged);
      // Realtime: connect to this tenant's namespace (`__META__.site`); identity
      // comes from the httpOnly JWT. Without this nothing ever connects and
      // useRealtime()'s onReady callbacks queue forever.
      if (__META__.site) LoopSocket.connect(__META__.site);
      return () => { Emitter.off("auth:changed", onAuthChanged); };
    });
  }

  // Seeded with the server-rendered document: the first navigation on the same
  // path (a list search, paging) then fetches data only and keeps the view
  // mounted instead of swapping it for a fresh one (inputs lost their focus).
  let metaCache: Record<string, any> = {};
  for (const doc of Object.values(initialDocuments)) {
    const instance = doc?.Document?.instance;
    if (instance && doc.key) metaCache[instance] = { key: doc.key, name: doc.Document?.name, Document: doc.Document };
  }
  let lastFetchedPath: string | null = seeded ? untrack(pathname) : null;
  let fetchId = 0;
  // Documents requested ahead of a click (link hover/focus/touch): url → { at, promise }.
  const prefetchCache = new Map<any, any>();

  // Navigation for consumers: primary → the real URL; a modal advances
  // its own in-memory path, never touching the browser URL.
  const navigate = (to?, options?) => {
    if (primary) return loopar.navigate(to, options);
    setLocalPath(typeof to === "string" ? to : String(to ?? ""));
  };

  const activeDocuments = createMemo(() => Object.values(Documents()).filter((doc: any) => doc.active));

  /**
   * The active document's view. Keyed by the document's key: the same
   * document again (a list search, paging, a refresh) keeps its view mounted
   * (state, focus) and only its Document changes.
   * `inModal` lets a View skip full-page behaviour (e.g. URL normalizing,
   * which from a modal would navigate the base page away).
   */
  const ActiveView = () => (
    <For each={activeDocuments()} keyed={(doc: any) => doc.key}>
      {(doc) => (
        // A document loaded by navigation fills in progressively; the one the
        // server rendered hydrates as rendered.
        <ProgressiveLoad value={untrack(() => !!doc().progressive)}>
          <Dynamic component={doc().View} Document={doc().Document} inModal={!primary} onClose={onClose} onSaved={onSaved} />
        </ProgressiveLoad>
      )}
    </For>
  );

  const [openNav, setOpenNav] = usePersist(__WORKSPACE_NAME__, undefined, { scope: "workspace" });

  // Theme: browser-only work (effects never run on the server), declared on
  // both sides so server and client make the same owners: hydration matches
  // nodes by their owner's position.
  onSettled(() => {
    const detect = () => window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const stored = storedTheme();
    if (!stored || stored === "system") {
      setStoredTheme(detect());
      setStoredSource("auto");
    } else if (!storedSource()) {
      setStoredSource("manual");
    }
  });

  // Follow the system's scheme while the theme was detected, not chosen.
  createEffect(storedSource, (source) => {
    if (source !== "auto") return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e?) => setStoredTheme(e.matches ? "dark" : "light");
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  });

  createEffect(
    () => ({ theme: storedTheme(), path: pathname() }),
    ({ theme }) => {
      const resolved = theme === "light" || theme === "dark"
        ? theme
        : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      const root = window.document.documentElement;
      root.classList.remove("light", "dark");
      root.classList.add(resolved);
    },
  );

  // A fetch is "current" while no newer navigation/refresh has started.
  // Checked AFTER every async step (fetch, then the lazy view import): a slow
  // chunk of an older document must never land on top of a newer one — that
  // rendered a previous page under the current URL.
  const isCurrentFetch = (id?) => id === undefined || id === fetchId;

  // One atomic swap: deactivate everything and activate `entry` in the SAME
  // update (two separate updates could interleave between concurrent loads
  // and leave two views active, or the wrong one).
  const activateDocument = (entry?) => {
    setDocuments(prevDocuments => {
      const next: Record<string, any> = {};
      // The same document again (same key: a list search, paging, a refresh)
      // updates its slot and keeps its View component, so the view stays
      // mounted (state, focus) instead of remounting. The server-rendered
      // document sits under another map key with its own View.
      let slot = entry.key;
      for (const [k, doc] of Object.entries(prevDocuments)) {
        if (doc.key === entry.key) slot = k;
        next[k] = doc.active ? { ...doc, active: false } : doc;
      }
      const previous = prevDocuments[slot];
      next[slot] = { ...entry, ...(previous?.View ? { View: previous.View } : {}), active: true };
      return next;
    });
  };

  const goToErrorView = (e?, id?) => {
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
      if (!isCurrentFetch(id)) return;
      navTrace('render-error', { code: Document.data.code, message: e.message });
      activateDocument({ View: Module.default, key: Document.key, Document });
    });
  };

  const loadDocument = (meta?, Module?) => {
    try {
      activateDocument({ View: Module.default, ...meta, progressive: true });
    } catch (err) {
      goToErrorView(err);
    }
  };

  const setDocument = (r?, id?, path?) => {
    let meta: Record<string, any> = {};

    if (metaCache[r.instance]) {
      const cached = metaCache[r.instance];
      cached.Document = { ...cached.Document, ...r };
      // The meta is cached per view (path), the slot is per record: another
      // record of the same form (User A → User B, a renamed record) gets its
      // own slot, so its form mounts with its values instead of keeping the
      // previous record's. The same record (refresh, list paging) keeps it.
      const key = r.name == null || r.name === cached.name ? cached.key : `${cached.key}:${r.name}`;
      meta = { ...cached, key };
    } else {
      meta = { key: r.key, name: r.name, Document: r };
      metaCache[r.instance] = meta;
    }

    // Only the view's code is awaited: its elements load as they render, so the
    // page fills in top to bottom instead of waiting for all of them.
    documentLoaders().AppSourceLoader(meta.Document).then((Module) => {
      if (!isCurrentFetch(id)) {
        navTrace('stale-document-dropped', { path, key: meta.key });
        return;
      }
      navTrace('render', { path, key: meta.key, entity: meta.Document?.Entity?.name });
      loadDocument(meta, Module);
    }).catch(e => goToErrorView(e, id));
  };

  // Transient server states (tenant restarting / re-initializing, app being
  // (re)installed) answer 502/503/504: retry the SAME navigation quietly a few
  // times before showing the error view. Never retries over a newer navigation.
  const RETRYABLE = [502, 503, 504];
  const MAX_RETRIES = 6;

  const fetchDocument = (url?, { attempt = 0, forceMeta = false, freeze }: Record<string, any> = {}): Promise<any> => {
    // Works off the path string alone (browser location for the base,
    // in-memory path for a modal) — one code path.
    const raw = String(url ?? '');
    if (raw.includes('#')) return Promise.resolve();

    const [rawPath, rawSearch = ''] = raw.split('?');
    const targetPath = rawPath || '/';
    const targetSearch = rawSearch ? `?${rawSearch}` : '';

    // A route into another workspace's shell (website → /portal/…, /desk/…)
    // is another page: load it whole. Fetched as a document of THIS
    // workspace, the server looked for it among this one's pages (404).
    if (primary && leavesWorkspace(targetPath, __WORKSPACE_NAME__)) {
      window.location.replace(targetPath + targetSearch);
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

    const currentFetchId = ++fetchId;
    const preloadedMeta = !forceMeta && !!metaCache[loopar.utils.urlInstance({ pathname: targetPath })];

    // The ONLY request that names a workspace (as a parameter) — RPCs never send one.
    const queryParams = Object.fromEntries(new URLSearchParams(targetSearch));

    // A response requested on hover is this navigation's, if still fresh. The
    // rest of the prefetched pages belong to the page being left.
    const prefetched = attempt === 0 && !forceMeta ? takePrefetch(prefetchCache, raw) : null;
    prefetchCache.clear();

    setPending(true);
    return new Promise<void>((resolve) => {
      const done = () => { if (currentFetchId === fetchId) setPending(false); resolve(); };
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
          if (currentFetchId !== fetchId) return resolve();

          // We asked for data only (meta cached) but the response carries no
          // meta we hold → ask once more for the full meta instead of
          // rendering a keyless/partial document.
          if (preloadedMeta && r && !r.key && !metaCache[r.instance]) {
            navTrace('meta-cache-miss', { path: raw, instance: r.instance });
            return resolve(fetchDocument(url, { attempt, forceMeta: true, freeze }));
          }

          lastFetchedPath = raw;
          setDocument(r, currentFetchId, raw);
          done();
        },
        error: e => {
          if (currentFetchId !== fetchId) return resolve();

          const code = Number(e?.code || e?.status);
          if (RETRYABLE.includes(code) && attempt < MAX_RETRIES) {
            const delay = Math.min(500 * 2 ** attempt, 4000);
            navTrace('retry', { path: raw, code, attempt: attempt + 1, delay });
            setTimeout(() => {
              // A newer navigation started meanwhile → it owns the view now.
              if (currentFetchId !== fetchId) return resolve();
              resolve(fetchDocument(url, { attempt: attempt + 1, forceMeta, freeze }));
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

          lastFetchedPath = raw;
          goToErrorView(e, currentFetchId);
          done();
        }
      };

      if (!prefetched) return request(handlers);
      navTrace('prefetch-hit', { path: raw });
      // A failed prefetch says nothing about now: ask again.
      prefetched.then(res => (res.ok ? handlers.success(res.data) : request(handlers)));
    });
  };

  /**
   * Request a page before it is clicked (link hover, focus, touch), so the
   * click finds the document — and the code of its view — already here. Same
   * request a navigation makes; kept PREFETCH_TTL_MS, then asked again.
   */
  const prefetch = (url?) => {
    if (!primary || versionWatch.isOutdated) return;
    const raw = String(url ?? '');
    if (!isPrefetchable(raw, __WORKSPACE_NAME__) || raw === untrack(pathname)) return;
    const [rawPath, rawSearch = ''] = raw.split('?');
    if (leavesWorkspace(rawPath, __WORKSPACE_NAME__)) return;

    const hit = prefetchCache.get(raw);
    if (hit && Date.now() - hit.at < PREFETCH_TTL_MS) return;

    const preloadedMeta = !!metaCache[loopar.utils.urlInstance({ pathname: rawPath })];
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
          const known = r?.instance && metaCache[r.instance];
          const warm = known ? { ...known, Document: { ...known.Document, ...r } } : { key: r?.key, Document: r };
          if (warm.key) Promise.all([documentLoaders().AppSourceLoader(warm.Document), DocumentComponentsLoader(warm)]).catch(() => {});
        },
        error: () => resolve({ ok: false }),
      });
    });
    prefetchCache.set(raw, { at: Date.now(), promise });
  };

  /**
   * Re-fetch the active document. force:true clears the meta cache so the
   * server returns full meta — fields, permissions, actions (`loopar.reload()`);
   * default keeps it and gets lightweight data + shallow merge (`loopar.refresh()`).
   */
  const refresh = (opts: Record<string, any> = {}) => {
    prefetchCache.clear();
    if (opts.force) metaCache = {};
    return fetchDocument(untrack(pathname), { freeze: opts.freeze });
  };

  const activeDocument = createMemo(() => (activeDocuments()[0] as any)?.Document);

  // Persisted UI state belongs to the active entity (its list view, designer
  // mode, panels…): another entity starts from the defaults. Named before the
  // documents below read their state (SSR included). A website's pages have
  // no entity of their own: the page is the context.
  const persistStore = useContext(PersistStateContext);
  usePersistContext(__WORKSPACE_NAME__ === "web" ? untrack(pathname) : untrack(activeDocument)?.Entity?.name || null);
  createEffect(
    () => (__WORKSPACE_NAME__ === "web" ? pathname() : activeDocument()?.Entity?.name || null),
    (ctx) => { persistStore?.setContext?.(ctx); },
  );

  const activeParentMenu = () => {
    const Document = activeDocument();
    return Document?.activeParentMenu || Document?.Entity?.name;
  };

  // Until hydrated, the theme must be the server's (no cookie → "dark", see
  // WorkspaceController.render): reading the system preference in the first
  // client render mismatched the server HTML.
  const [hydrated, setHydrated] = createSignal(false);
  onSettled(() => { setHydrated(true); });

  const theme = createMemo(() => {
    const stored = storedTheme();
    if (stored === "light" || stored === "dark") return stored;

    const cookieTheme = loopar.cookie.get(storageKey);
    if (cookieTheme === "light" || cookieTheme === "dark") return cookieTheme;

    if (hydrated()) {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return "dark";
  });

  // Navigation: a new path is fetched (the first one is the server's, when seeded).
  createEffect(pathname, (path) => {
    if (lastFetchedPath === path) return;
    fetchDocument(path);
    if (__WORKSPACE_NAME__ === "web") setOpenNav(false);
  });

  createEffect(activeDocument, (Document) => {
    if (!Document) return;
    const entity: Record<string, any> = Document.Entity || {};
    if (Document.activeParentMenu || entity?.name) {
      const activeDocumentName = entity?.name;
      if (activeDocumentName && activeDocumentName !== untrack(activePage)) setActivePage(activeDocumentName);
    }
    setActiveModule(moduleOfDocument(Document));
  });

  const value = {
    get theme() { return theme(); },
    __META__,
    setTheme,
    get openNav() { return openNav(); },
    setOpenNav: (next?) => setOpenNav(next),
    toogleSidebarNav: () => setOpenNav(prev => !prev),
    get menuItems() { return props.menuItems; },
    get activeParentMenu() { return activeParentMenu(); },
    ENVIRONMENT: __META__.environment || props.ENVIRONMENT,
    ActiveView,
    get hasActiveView() { return activeDocuments().length > 0; },
    get activePage() { return activePage(); },
    get activeModule() { return activeModule(); },
    refresh,
    get isPending() { return isPending(); },
    workspace: __WORKSPACE_NAME__,
    get pathname() { return pathname(); },
    award,
    get user() { return user(); },
    navigate,
    prefetch,
    isModal: !primary,
    onClose,
  };

  return (
    <WorkspaceProviderContext value={value}>
      {props.children}
    </WorkspaceProviderContext>
  );
}
