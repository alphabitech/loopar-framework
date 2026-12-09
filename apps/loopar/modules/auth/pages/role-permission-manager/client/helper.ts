'use strict';

export function avatarColor(name?) {
  const colors = ["#6366f1","#8b5cf6","#ec4899","#14b8a6","#f59e0b","#10b981","#3b82f6"];
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) & 0xffff;
  return colors[h % colors.length];
}

export function cap(s?) { return s.charAt(0).toUpperCase() + s.slice(1); }

export function getOwnActions(acts?, commonActions?) {
  return Object.keys(acts).filter(a => !commonActions.includes(a));
}

export function makeGridCols(commonActions?, hasOwn?) {
  return `260px ${commonActions.map(() => '72px').join(' ')}${hasOwn ? ' 90px' : ''}`;
}

// Keys are `${document}:${action.toLowerCase()}` on both sides: the catalog
// lists actions Capitalized (from `actionList` → "List") while grants may be
// stored lowercase (seeded roles). The server normalizes the same way.
export const permKey = (document?, action?) => `${document}:${String(action ?? '').toLowerCase()}`;
const lc = k => String(k ?? '').toLowerCase();

/** Scopes a grant can have, in the order the scope pill cycles through them. */
export const SCOPES = ['all', 'own', 'portal'];
const SCOPE_RANK = { own: 1, portal: 2, all: 3 };
export const scopeOf = s => (SCOPES.includes(s) ? s : 'all');
/** Widest of two scopes ('portal' over 'own'); null-safe. */
export const widestScope = (a?, b?) => (!a ? b : !b ? a : SCOPE_RANK[a] >= SCOPE_RANK[b] ? a : b);
/** Next scope for the pill: all → own → portal → all. */
export const nextScope = s => SCOPES[(SCOPES.indexOf(scopeOf(s)) + 1) % SCOPES.length];
export const SCOPE_LABEL = { all: 'all records', own: 'own records', portal: "portal records" };

/** Module grant keys are spelled like folders or like records: one form. */
const moduleNorm = m => lc(m).replace(/[\s_-]/g, '');
const normKey = k => {
  const l = lc(k);
  if (!l.startsWith('module:')) return l;
  const i = l.lastIndexOf(':');
  return `module:${moduleNorm(l.slice(7, i))}${l.slice(i)}`;
};

/**
 * Keys that would cover (document, action) for a document of `app` in
 * `modules` (its module and parent module), most specific first. A
 * restricted action is only covered by its own key or `*:*`. Mirrors
 * PermissionManager.scope() on the server.
 */
export function coveringKeys(app?, document?, action?, modules = [], restricted = false) {
  if (restricted) return [permKey(document, action), '*:*'];
  return [
    permKey(document, action),
    `${document}:*`,
    ...modules.flatMap(m => [permKey(`Module:${m}`, action), `Module:${m}:*`]),
    permKey(`App:${app}`, action),
    `App:${app}:*`,
    permKey('*', action),
    '*:*',
  ];
}

/**
 * Resolve one cell against what the server returned for the subject.
 *   resolved = { direct: [keys], inherited: {key: [sources]}, denied: [keys],
 *                scopes: {key: 'own'|'portal'}, modules: {doc: [modules]},
 *                restricted: [keys], linkReads: {key: [linking docs]} }
 * Returns { granted, kind: 'deny'|'direct'|'wildcard'|'role'|'link'|'none', via, scope, key, restricted }
 *   via   – the covering key (wildcard), the role paths (role) or the
 *           documents that link here (link) that provide it
 *   scope – 'all' | 'own' | 'portal': the widest of every provider of the cell
 *           ('portal' over 'own'), like PermissionManager.scope()
 */
export function resolveCell(resolved?, app?, document?, action?) {
  const key = permKey(document, action);
  const index = indexOf(resolved);
  const { direct, denied, inherited, scopes, restricted } = index;
  const isRestricted = restricted.has(lc(key));

  if (denied.has(lc(key))) return { granted: false, kind: 'deny', via: null, scope: null, key, restricted: isRestricted };

  const keys = coveringKeys(app, document, action, resolved?.modules?.[document] ?? [], isRestricted).map(normKey);
  let hit = null;
  for (const l of keys) {
    if (direct.has(l)) { hit = { kind: l === lc(key) ? 'direct' : 'wildcard', via: l, l }; break; }
    if (inherited[l]) { hit = { kind: 'role', via: inherited[l], l }; break; }
  }
  if (!hit) {
    const linking = index.linkReads[lc(key)];
    if (linking) return { granted: true, kind: 'link', via: linking, scope: 'all', key, restricted: isRestricted };
    return { granted: false, kind: 'none', via: null, scope: null, key, restricted: isRestricted };
  }

  const providers = keys.filter(l => direct.has(l) || inherited[l]);
  const scope = providers.map(l => scopeOf(scopes[l])).reduce(widestScope, null);
  return { granted: true, kind: hit.kind, via: hit.via, scope, key, coveringKey: hit.l, restricted: isRestricted };
}

// The lookup sets of one payload, built once per payload (a grid resolves
// thousands of cells against the same one).
const indexes = new WeakMap();
function indexOf(resolved?) {
  if (resolved && indexes.has(resolved)) return indexes.get(resolved);
  const byKey = obj => Object.fromEntries(Object.entries(obj ?? {}).map(([k, v]) => [normKey(k), v]));
  const index = {
    direct: new Set((resolved?.direct ?? []).map(normKey)),
    denied: new Set((resolved?.denied ?? []).map(lc)),
    inherited: byKey(resolved?.inherited),
    scopes: byKey(resolved?.scopes),
    restricted: new Set((resolved?.restricted ?? []).map(lc)),
    linkReads: byKey(resolved?.linkReads),
  };
  if (resolved) indexes.set(resolved, index);
  return index;
}

/** permissions map {app: {doc: {action: bool}}} built from a resolved payload. */
export function buildPermissionsFromResolved(catalog?, resolved?) {
  const result: Record<string, any> = {};
  for (const [app, docs] of Object.entries(catalog ?? {})) {
    result[app] = {};
    for (const [doc, actions] of Object.entries(docs)) {
      result[app][doc] = {};
      for (const action of actions) {
        result[app][doc][action] = resolveCell(resolved, app, doc, action).granted;
      }
    }
  }
  return result;
}

// Legacy: flat set of keys → permissions map (still used by callers that only have `assigned`).
export function buildPermissions(catalog?, assignedSet?) {
  return buildPermissionsFromResolved(catalog, { direct: [...assignedSet], inherited: {}, denied: [], scopes: {} });
}

export function expandWildcard(permissions?, app?, document?, action?) {
  const acts: Record<string, any> = permissions[app]?.[document] ?? {};
  const expanded: Record<string, any> = {};
  for (const a of Object.keys(acts)) expanded[a] = a !== action;
  return { ...permissions, [app]: { ...permissions[app], [document]: expanded } };
}

export function countAppAssigned(docs?) {
  return Object.values(docs).flatMap(a => Object.values(a)).filter(Boolean).length;
}

export function countAppTotal(docs?) {
  return Object.values(docs).flatMap(a => Object.keys(a)).length;
}

export function countTotalAssigned(permissions?) {
  return Object.values(permissions)
    .flatMap(docs => Object.values(docs).flatMap(a => Object.values(a)))
    .filter(Boolean).length;
}

export function updateCell(permissions?, app?, document?, action?, assign?) {
  return { ...permissions, [app]: { ...permissions[app], [document]: { ...permissions[app][document], [action]: assign } } };
}

export function updateColumn(permissions?, app?, action?, assign?) {
  const updated: Record<string, any> = {};
  for (const [doc, acts] of Object.entries(permissions[app] ?? {}))
    updated[doc] = action in acts ? { ...acts, [action]: assign } : { ...acts };
  return { ...permissions, [app]: updated };
}

export function updateAllDoc(permissions?, app?, document?, assign?) {
  const acts: Record<string, any> = permissions[app]?.[document] ?? {};
  const updated: Record<string, any> = {};
  for (const a of Object.keys(acts)) updated[a] = assign;
  return { ...permissions, [app]: { ...permissions[app], [document]: updated } };
}
