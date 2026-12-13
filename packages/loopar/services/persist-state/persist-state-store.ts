import Cookies from 'js-cookie';

/**
 * persist-state store: persisted, SSR-consistent UI state, in two scopes.
 *
 *   workspace  The user's desk-wide choices: collapsed sidebar, active app,
 *              open modules. Few keys; kept until changed.
 *              Cookie `loopar-ws-<workspace>`.
 *   context    The state of what is being worked on: the active entity (its
 *              list view, designer mode, editor panel, tabs, sections…). One
 *              context at a time: when the entity changes, its state starts
 *              from the defaults and the previous one is dropped.
 *              Cookie `loopar-ctx-<workspace>` = { ctx, data }.
 *
 * Both cookies are read by the server during SSR, so a reload renders the
 * same state the client hydrates. Size stays bounded by construction (one
 * entity's state plus a handful of desk keys): keeping every entity ever
 * visited grew the old single cookie past the ~4 KB browsers accept, and
 * from then on every write was silently refused.
 *
 * Cookies are `Path`-scoped to their workspace, so desk state never travels
 * on web requests and vice versa.
 */

const COOKIE_EXPIRES_DAYS = 365;
/** The single cookie (and localStorage copy) of the previous version: removed once read. */
const LEGACY_PREFIX = 'loopar-ps-';

export type PersistScope = 'workspace' | 'context';

/**
 * Coarse `Path` scope per workspace. Coarse on purpose: one cookie per area
 * (a handful total), not one per route.
 */
function workspacePath(workspace?) {
  switch (workspace) {
    case 'desk': return '/desk';
    case 'auth': return '/auth';
    case 'loopar': return '/loopar';
    default: return '/';
  }
}

function safeParse(raw?) {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Create a persist-state store.
 *
 * One instance per render tree: on the client it is created once and lives
 * for the page session; on the server it is created once per request, so
 * there is no cross-request state leak (no module-level global).
 *
 * @param {Object} opts
 * @param {string} opts.workspace - Current workspace name.
 * @param {Object} [opts.serverManager] - Server cookie manager (SSR only); exposes `get(name)`.
 * @param {boolean} [opts.persistContext] - false in modals: their entity's state
 *   stays in memory and never replaces the page's context.
 */
export function createPersistStateStore({ workspace, serverManager, persistContext = true }: Record<string, any> = {}) {
  const ws = workspace || 'desk';
  const workspaceCookie = `loopar-ws-${ws}`;
  const contextCookie = `loopar-ctx-${ws}`;
  const cookiePath = workspacePath(ws);
  const isServer = typeof window === 'undefined';
  const read = (name: string) => (isServer ? serverManager?.get?.(name) : Cookies.get(name));
  const write = (name: string, value: unknown) =>
    Cookies.set(name, JSON.stringify(value), { path: cookiePath, expires: COOKIE_EXPIRES_DAYS, sameSite: 'lax' });

  let workspaceData: Record<string, unknown> = safeParse(read(workspaceCookie));
  const storedContext = safeParse(read(contextCookie));
  /** The context named by the cookie, until the page says which one it is. */
  let ctx: string | null = typeof storedContext.ctx === 'string' ? storedContext.ctx : null;
  let contextData: Record<string, unknown> = storedContext.data && typeof storedContext.data === 'object' ? storedContext.data : {};

  // The previous version kept everything in one cookie (and a localStorage
  // copy): drop both, the new cookies start from defaults.
  if (!isServer && Cookies.get(LEGACY_PREFIX + ws) !== undefined) {
    Cookies.remove(LEGACY_PREFIX + ws, { path: cookiePath });
    try { localStorage.removeItem(LEGACY_PREFIX + ws); } catch { /* unavailable */ }
  }

  const listeners = new Set<() => void>();

  return {
    workspace: ws,

    /**
     * Name the current context (the active entity). Called while rendering,
     * before the page's components read their state: a different context
     * starts empty. Idempotent and silent (no notification during render).
     */
    setContext(next?: string | null) {
      // No context yet (a render before the document is active) is not a
      // change: it must not wipe the state the cookie brought.
      if (!next || next === ctx) return;
      ctx = next;
      contextData = {};
      // The cookie follows at once: going back to the previous entity starts
      // from its defaults too, not from what the cookie still held.
      if (!isServer && persistContext) write(contextCookie, { ctx, data: contextData });
    },

    get(key?, scope: PersistScope = 'context') {
      return scope === 'workspace' ? workspaceData[key] : contextData[key];
    },

    /** Write `key` in its scope, persist that scope's cookie, notify subscribers. */
    set(key?, value?, scope: PersistScope = 'context') {
      if (scope === 'workspace') {
        if (workspaceData[key] === value) return;
        workspaceData = { ...workspaceData, [key]: value };
        if (!isServer) write(workspaceCookie, workspaceData);
      } else {
        if (contextData[key] === value) return;
        contextData = { ...contextData, [key]: value };
        if (!isServer && persistContext && ctx) write(contextCookie, { ctx, data: contextData });
      }
      listeners.forEach((listener) => listener());
    },

    /** Subscribe to any change; returns an unsubscribe function. */
    subscribe(listener?) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
