import { createContext, createSignal, useContext } from "solid-js";

/*
 * The current user's permissions on this page: module state shared by the
 * whole page (AuthProvider fills it), the checks that read it, and the context
 * useAuth() reads. A leaf module (imports nothing from the app): editing the
 * provider or anything that imports it never resets the sets or re-creates the
 * context under HMR.
 */

let _permSet = null;
let _publicSet = new Set<any>();
let _deniedSet = new Set<any>();
// Restricted actions: only `*:*` or their own key grant them, no wildcard.
let _restrictedSet = new Set<any>();
// permKey -> 'own' | 'portal' for grants narrowed to the user's own records
// or to their portal subjects' records (a granted key absent here is 'all').
// Mirrors PermissionManager.scope().
let _scopes: Record<string, any> = {};
let _userId = null;
// Whether a provider already initialized the sets on this page.
let _ready = false;

const OWNER_FIELD = '__created_by__';

// Bumped when the sets are refreshed (permissionsChanged): every check reads
// it, so whatever a check decided (a button, a menu entry) is decided again.
const [version, bump] = createSignal(0);

/** Public keys arrive packed as `[[docs], [actions]]` pairs (PermissionManager `compactKeys`). */
function expandKeys(groups?) {
  const keys = new Set<any>();
  for (const [docs, actions] of groups ?? []) {
    for (const doc of docs) for (const action of actions) keys.add(`${doc}:${action}`);
  }
  return keys;
}

function initSets({ private: priv, public: pub, denied = [], restricted = [], scopes = {} }: Record<string, any> = {}) {
  _permSet = priv === null ? null : new Set(priv ?? []);
  _publicSet = expandKeys(pub);
  _deniedSet = new Set(denied);
  _restrictedSet = expandKeys(restricted);
  _scopes = scopes ?? {};
}

const normDoc = d => String(d ?? '').toLowerCase().replaceAll(" ", "");
const normAct = a => String(a ?? '').toLowerCase();

/**
 * Effective scope of (document, action) for the current user:
 * 'all' | 'own' | 'portal' | null (not permitted). Widest scope wins, like
 * the server ('portal' over 'own').
 */
function permissionScope(document?, action?) {
  version();
  const doc = normDoc(document);
  const act = normAct(action);
  const key = `${doc}:${act}`;

  if (_publicSet.has(key)) return 'all';
  // Denied wins over the Administrator too: the server denies app-source
  // writes to everyone in production (core/auth/source-lock.ts).
  if (_deniedSet.has(key)) return null;
  if (_permSet === null) return 'all';          // Administrator

  const candidates = _restrictedSet.has(key) ? ['*:*', key] : ['*:*', `${doc}:*`, `*:${act}`, key];
  let result = null;
  for (const k of candidates) {
    if (!_permSet.has(k)) continue;
    const s = ['own', 'portal'].includes(_scopes[k]) ? _scopes[k] : 'all';
    if (s === 'all') return 'all';
    if (result !== 'portal') result = s;
  }
  return result;
}

function checkPermission(document?, action?) {
  return permissionScope(document, action) !== null;
}

/**
 * Can the current user perform `action` on this specific `record`?
 * Cosmetic only (hide buttons) — the server is the source of truth.
 * `ownerField` lets an entity that resolves ownership through another
 * column (e.g. 'customer') pass it; `owner` overrides the comparison value.
 */
function checkRecordPermission(document?, action?, record?, { ownerField = OWNER_FIELD, owner }: Record<string, any> = {}) {
  const scope = permissionScope(document, action);
  if (scope === null) return false;
  if (scope === 'all') return true;
  // The server only hands a 'portal' grant the records of the user's subjects.
  if (scope === 'portal') return true;
  const value = owner ?? record?.[ownerField];
  return value != null && value === _userId;
}

/**
 * Fills the sets from the server's permissions. In the browser a provider
 * mounted later without permissions (a modal mini-workspace) keeps the page's
 * sets: initializing from nothing would deny everything on the base page until
 * the next reload. The server always initializes: its module state outlives a request.
 */
export function initPermissions(permissions?, userId?) {
  if (typeof window === "undefined" || permissions !== undefined || !_ready) {
    _userId = userId ?? null;
    initSets(permissions);
    _ready = true;
  }
}

/** Replaces the sets with a fresh read from the server (permissionsChanged). */
export function refreshPermissionSets(permissions?) {
  initSets(permissions);
  bump((v) => v + 1);
}

export const AuthContext = createContext<any>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

export { checkPermission as award, permissionScope as scope, checkRecordPermission as canOn };
