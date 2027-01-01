'use strict';

import { Op } from "db-env";
import type { EntityRef } from '../types.ts';
import { loopar } from "loopar";
import { ActionScanner } from "./ActionScanner.ts";
import { broadcast, onCluster } from "../cluster/cluster.ts";
import { requestContext } from "../server/router/request-context.ts";
import { isSourceLockedAction, sourceLockedKeys } from "./source-lock.ts";

/**
 * Process-wide singleton, but the CORE model runs one process for every tenant,
 * so all state MUST be namespaced per tenant. Previously #store/#deniedStore
 * were keyed by username alone and #publicActions was a single Set: the same
 * username in two tenants collided (last boot() won) and one tenant's public
 * actions applied to all — a cross-tenant authorization leak. Now every
 * container is nested under the request tenant (loopar.requestTenantId), the
 * same pattern cacheManager already uses for its keys.
 *
 * The ORM hooks (registered via the `loopar` proxy) resolve to the request's
 * tenant at fire time, and #reload/#emitUpdate are tenant-scoped, so wiring
 * them per boot stays correct.
 */
/**
 * Scope of a grant: how far a permitted action reaches.
 *   all      → any record of the document
 *   own      → only records where the user is the owner (see AuthController /
 *              BaseController.ownerField). Ownership never grants by itself:
 *              the action grant is required first, `own` only narrows it.
 *   portal   → only records of the subjects (e.g. customers) the portal user
 *              belongs to (see auth/portal-scope.ts). Narrows like `own`.
 * When the same key is granted twice (user + role, two roles) the widest wins;
 * between the two narrowing scopes, `portal` wins over `own`.
 */
export const SCOPE = Object.freeze({ ALL: 'all', OWN: 'own', PORTAL: 'portal' });
/** Quiet window before announcing permission changes (see #emitUpdate). */
const PERMISSIONS_EMIT_DELAY_MS = 400;

const SCOPE_RANK = { [SCOPE.OWN]: 1, [SCOPE.PORTAL]: 2, [SCOPE.ALL]: 3 };
export const normalizeScope = s => {
  const v = String(s ?? '').toLowerCase();
  return v === SCOPE.OWN || v === SCOPE.PORTAL ? v : SCOPE.ALL;
};
/**
 * Scope of a stored grant when loading permissions. Fails closed: a value
 * that isn't a known scope (e.g. a renamed one whose data wasn't migrated
 * yet) grants nothing, instead of widening to 'all'.
 */
const storedScope = s => {
  const v = String(s ?? '').trim().toLowerCase();
  if (!v) return SCOPE.ALL;
  if ((Object.values(SCOPE) as string[]).includes(v)) return v;
  console.warn(`[permissions] unknown scope "${s}" ignored (grant skipped)`);
  return null;
};
const widest = (a, b) => (!a ? b : !b ? a : (SCOPE_RANK[a] >= SCOPE_RANK[b] ? a : b));

/** Desk writes that a read-only entity (see Entity `read_only`) never allows. */
export const READ_ONLY_DENIED_ACTIONS = new Set(['create', 'update', 'changeprotected']);

/** Is `action` a hand write on an entity whose records only the app's flows write? */
export function isReadOnlyWrite(document, action) {
  if (!READ_ONLY_DENIED_ACTIONS.has(String(action || '').toLowerCase())) return false;
  return !!loopar.getRef?.(document)?.read_only;
}

/** A storage entity has no door: nobody is granted anything on it. */
const isStorage = (document) => !!loopar.getRef?.(document)?.is_storage;

class PermissionManagerClass {
  // tenant -> Map(username -> Map(permKey -> scope))
  #storesByTenant = new Map<string, Map<string, Map<string, string>>>();
  // tenant -> Map(username -> Set(permKey))
  #deniedByTenant = new Map<string, Map<string, Set<string>>>();
  // tenant -> Set(permKey)
  #publicByTenant = new Map();
  // tenant -> string[]
  #allActionsByTenant = new Map();
  // tenant -> Set(permKey) of restricted actions (see #restricted)
  #restrictedByTenant = new Map();
  // tenant -> Map(roleName -> { disabled, includes: string[] })
  #roleGraphByTenant = new Map();
  // tenant -> { refs, links: Map(docKey -> Set(entity)) }
  #linkMapByTenant = new Map();

  /** Tenant namespace for the current request (falls back to core outside one). */
  #tenant() {
    return loopar.requestTenantId ?? '__core__';
  }

  #store() {
    const t = this.#tenant();
    let m = this.#storesByTenant.get(t);
    if (!m) { m = new Map(); this.#storesByTenant.set(t, m); }
    return m;
  }

  #denied() {
    const t = this.#tenant();
    let m = this.#deniedByTenant.get(t);
    if (!m) { m = new Map(); this.#deniedByTenant.set(t, m); }
    return m;
  }

  #public() {
    const t = this.#tenant();
    let s = this.#publicByTenant.get(t);
    if (!s) { s = new Set(); this.#publicByTenant.set(t, s); }
    return s;
  }

  /**
   * Restricted actions: the ones a controller lists in `static
   * restrictedActions` (e.g. writing off an invoice). No wildcard covers them
   * — neither "*" on the document nor its module or app — only `*:*` or a
   * grant that names the action. So a role made of wildcards never reaches
   * them by accident; the app's Manager convention names them (Installer).
   */
  #restricted() {
    const t = this.#tenant();
    let s = this.#restrictedByTenant.get(t);
    if (!s) { s = new Set(); this.#restrictedByTenant.set(t, s); }
    return s;
  }

  isRestricted(document, action) {
    return this.#restricted().has(this.#buildKey(document, action));
  }

  #buildKey(document, action) {
    let doc = String(document).toLowerCase().replaceAll(" ", "");
    // Module names are spelled as folders ("point-of-sale") or as records
    // ("Point of Sale"): one key for both.
    if (doc.startsWith("module:")) doc = doc.replace(/[-_]/g, "");
    return `${doc}:${String(action).toLowerCase()}`;
  }

  /**
   * App-level grants: `document = "App:<app>"` covers every document of that
   * app (same idea as the existing `Module:<name>` special case). Resolved
   * through the document's ref, so entities added to the app later are
   * covered without touching the grants.
   */
  static APP_PREFIX = 'App:';

  #appKeys(document, action) {
    const app = ActionScanner.getApp(document);
    if (!app) return [];
    const doc = `${PermissionManagerClass.APP_PREFIX}${app}`;
    return [this.#buildKey(doc, '*'), this.#buildKey(doc, action)];
  }

  /**
   * Module-level grants: `document = "Module:<module>"` covers every document
   * of that module and of its submodules, like `App:<app>` does for an app.
   * A module's roles (Installer `moduleRoles`) are made of them.
   */
  static MODULE_PREFIX = 'Module:';

  /** Modules a document belongs to: its own and, for a submodule, the parent's. */
  modulesOf(document) {
    const module = loopar.getRef(document)?.__MODULE__;
    if (!module) return [];
    const parent = this.#parentModuleOf(module);
    return parent ? [module, parent] : [module];
  }

  // deskMenu -> Map(submodule -> parent module); rebuilt when the menu is.
  #parentsCache = { menu: null, parents: new Map() };

  #parentModuleOf(module) {
    const menu = loopar.deskMenu || [];
    if (this.#parentsCache.menu !== menu) {
      const parents = new Map();
      for (const app of menu) {
        for (const m of (app.modules || [])) {
          for (const s of (m.submodules || [])) parents.set(String(s?.link ?? s).toLowerCase(), m.link);
        }
      }
      this.#parentsCache = { menu, parents };
    }
    return this.#parentsCache.parents.get(String(module).toLowerCase()) ?? null;
  }

  #moduleKeys(document, action) {
    return this.modulesOf(document).flatMap(m => {
      const doc = `${PermissionManagerClass.MODULE_PREFIX}${m}`;
      return [this.#buildKey(doc, '*'), this.#buildKey(doc, action)];
    });
  }

  #registerHooks() {
    loopar.hook("User Role", "afterSave", async ({doc}) => {
      await this.#reload(doc.user);
      this.#emitUpdate(doc.user);
    });

    // Read the holder again, as after a save: dropping the cached entry alone
    // left them with no grants at all (checks are sync and only read the
    // cache) until the server restarted.
    loopar.hook("User Role", "afterDelete", async ({doc}) => {
      const user = doc?.user ?? (doc?.name != null
        ? (await loopar.db.qx()('User Role').where({ name: doc.name }).first('user'))?.user
        : null);
      if (user) {
        await this.#reload(user);
        this.#emitUpdate(user);
      } else {
        // Holder unknown (the row is gone): read every cached user again.
        await Promise.all([...this.#store().keys()].map((name) => this.#reload(name)));
        this.#emitUpdate(null);
      }
    });

    loopar.hook("Permission", "afterSave", async ({doc}) => {
      if (doc.relation === 'Role') {
        await this.#reloadRole(doc.relation_name);
      } else {
        await this.#reload(doc.relation_name);
        this.#emitUpdate(doc.relation_name);
      }
    });

    // A delete reports only the row's name (db deleteRow): read whose grant
    // it was from the row (a soft delete keeps it). Without this, a revoked
    // grant stayed in force until the server restarted.
    loopar.hook("Permission", "afterDelete", async ({doc}) => {
      let { relation, relation_name } = doc ?? {};
      if (!relation && doc?.name != null) {
        const row = await loopar.db.qx()('Permission').where({ name: doc.name }).first('relation', 'relation_name');
        relation = row?.relation;
        relation_name = row?.relation_name;
      }
      if (relation === 'Role' && relation_name) {
        await this.#reloadRole(relation_name);
      } else if (relation && relation_name) {
        await this.#reload(relation_name);
        this.#emitUpdate(relation_name);
      } else {
        // Holder unknown (the row is gone): read every cached user again.
        await Promise.all([...this.#store().keys()].map((name) => this.#reload(name)));
        this.#emitUpdate(null);
      }
    });

    // A role's includes (child rows) and its disabled flag are saved with the
    // role: the graph changes, so every holder of the role — directly or
    // through a role that includes it — is read again.
    // ORM hooks run after the commit without being awaited; the Role model
    // also calls roleChanged() from its own afterSave/delete, awaited.
    const onRoleChange = async ({doc}) => { if (doc?.name) await this.roleChanged(doc.name); };
    loopar.hook("Role", "afterSave", onRoleChange);
    loopar.hook("Role", "afterDelete", onRoleChange);

    loopar.hook("Module", "afterSave", async () => { this.#allActionsByTenant.delete(this.#tenant()); });
    loopar.hook("Module", "afterDelete", async () => { this.#allActionsByTenant.delete(this.#tenant()); });
  }

  /** Boolean gate — unchanged contract: true when granted in ANY scope. */
  can(document: string, action: string, username?: string | null) {
    return this.scope(document, action, username) !== null;
  }

  /**
   * Effective scope for (document, action, user): 'all' | 'own' | 'portal' | null.
   * null = not permitted. Administrator and public actions are always 'all'.
   */
  scope(document: string, action: string, username?: string | null, { includePublic = true } = {}): string | null {
    username = username ?? loopar.auth.user() ?? 'Guest';
    if (isStorage(document) || isReadOnlyWrite(document, action)) return null;
    // App source in production: refused for everyone (see source-lock.js).
    if (isSourceLockedAction(document, action)) return null;
    if (username === 'Administrator') return SCOPE.ALL;

    const key = this.#buildKey(document, action);

    if (includePublic && this.#public().has(key)) return SCOPE.ALL;

    const denied = this.#denied().get(username);
    if (denied?.has(key)) return null;

    const grants = this.#store().get(username);
    if (!grants) return null;

    if (this.#restricted().has(key)) return widest(grants.get('*:*'), grants.get(key)) ?? null;

    let result = null;
    for (const k of [
      '*:*',
      this.#buildKey(document, '*'),
      this.#buildKey('*', action),
      ...this.#appKeys(document, action),
      ...this.#moduleKeys(document, action),
      key,
    ]) {
      const s = grants.get(k);
      if (s) result = widest(result, s);
      if (result === SCOPE.ALL) break;
    }
    return result;
  }

  /**
   * Scope the user was granted through roles, ignoring public actions: what
   * guards data a public action doesn't cover (e.g. a record's private files).
   */
  grantedScope(document, action, username) {
    return this.scope(document, action, username, { includePublic: false });
  }

  /**
   * Whether the user holds a grant of exactly (document, action): wildcard
   * grants ("*" on the document, its app or every document) don't count.
   * For actions that must be named to be given, e.g. a workflow transition
   * narrowed to some roles (`transition:<Action>`). Administrator has none:
   * callers decide what Administrator may do.
   */
  grantedExactly(document, action, username) {
    username = username ?? loopar.auth.user() ?? 'Guest';
    const key = this.#buildKey(document, action);
    if (this.#denied().get(username)?.has(key)) return false;
    return !!this.#store().get(username)?.get(key);
  }

  /* ----------------------------------------------------- grant ceiling */

  /** Loads a user's grants when they aren't cached yet (no update broadcast). */
  async ensureLoaded(username) {
    if (!username || username === 'Administrator') return;
    if (!this.#store().has(username)) await this.#reload(username);
  }

  /** A user's grants as stored (wildcards unexpanded): [{ key, scope }]. */
  grantsOf(username) {
    return [...(this.#store().get(username) ?? new Map())].map(([key, scope]) => ({ key, scope }));
  }

  /** The grants a role gives, with the roles it includes: [{ document, action, scope }]. */
  async roleGrants(role) {
    const graph = await this.#roleGraph();
    const names = this.expandRoles([role], graph);
    if (!names.length) return [];
    return await loopar.db.getAll('Permission', ['document', 'action', 'scope'],
      { relation: 'Role', relation_name: { [Op.in]: names }, deny: { [Op.or]: [null, 0] } });
  }

  /** App and parent module of a module, from the desk menu. */
  #moduleOwners(module) {
    const k = String(module).toLowerCase().replace(/[\s_-]/g, '');
    const norm = (v) => String(v?.link ?? v ?? '').toLowerCase().replace(/[\s_-]/g, '');
    for (const app of loopar.deskMenu || []) {
      for (const m of app.modules || []) {
        if (norm(m) === k) return { app: app.name, parent: null };
        if ((m.submodules || []).some(s => norm(s) === k)) return { app: app.name, parent: m.link };
      }
    }
    return { app: null, parent: null };
  }

  /** Is the key `doc:action` (stored form) inside the range of `document`:`action`? */
  #keyWithin(key, document, action) {
    const i = key.lastIndexOf(':');
    const kDoc = key.slice(0, i), kAct = key.slice(i + 1);
    const act = String(action).toLowerCase();
    if (act !== '*' && kAct !== '*' && kAct !== act) return false;
    const doc = String(document);
    if (doc === '*') return true;
    const target = this.#buildKey(doc, 'x').slice(0, -2);
    if (kDoc === target) return true;
    if (/^(app|module):/.test(kDoc)) return false;
    const m = /^(app|module):(.+)$/i.exec(doc);
    if (!m) return false;
    if (m[1].toLowerCase() === 'app') return String(ActionScanner.getApp(kDoc) ?? '').toLowerCase() === m[2].toLowerCase();
    const want = m[2].toLowerCase().replace(/[\s_-]/g, '');
    return this.modulesOf(kDoc).some(x => String(x).toLowerCase().replace(/[\s_-]/g, '') === want);
  }

  /**
   * Does `username` hold (document, action) at least at `scope`? What a
   * grant ceiling compares (auth/grant-guard.ts): nobody gives more than
   * they have. A concrete key is resolved like any permission check
   * (wildcards, roles, denies, restricted actions); a wildcard
   * (`*`, `App:x`, `Module:x`, action `*`) only by an equal or wider
   * wildcard, with no deny inside its range — it also reaches documents
   * added later. Keys nobody can use (read-only writes, locked source) are
   * no privilege.
   */
  covers(username, document, action, scope = SCOPE.ALL) {
    if (username === 'Administrator') return true;
    const grants = this.#store().get(username);
    if (!grants) return false;
    const need = SCOPE_RANK[normalizeScope(scope)];
    const enough = (s) => !!s && SCOPE_RANK[s] >= need;
    const doc = String(document), act = String(action);
    const lower = doc.toLowerCase();
    const wildDoc = doc === '*' || lower.startsWith('app:') || lower.startsWith('module:');

    if (!wildDoc && act !== '*') {
      if (isStorage(doc) || isReadOnlyWrite(doc, act) || isSourceLockedAction(doc, act)) return true;
      return enough(this.scope(doc, act, username, { includePublic: false }));
    }

    const keys = ['*:*'];
    if (act !== '*') keys.push(this.#buildKey('*', act));
    if (doc !== '*') {
      keys.push(this.#buildKey(doc, '*'));
      if (act !== '*') keys.push(this.#buildKey(doc, act));
      const mod = /^module:(.+)$/i.exec(doc);
      if (mod) {
        const { app, parent } = this.#moduleOwners(mod[1]);
        if (app) keys.push(this.#buildKey(`App:${app}`, '*'), ...(act !== '*' ? [this.#buildKey(`App:${app}`, act)] : []));
        if (parent) keys.push(this.#buildKey(`Module:${parent}`, '*'), ...(act !== '*' ? [this.#buildKey(`Module:${parent}`, act)] : []));
      } else if (!wildDoc) {
        keys.push(...this.#appKeys(doc, '*'), ...this.#moduleKeys(doc, '*'));
      }
    }
    if (!keys.some(k => enough(grants.get(k)))) return false;

    for (const k of this.#denied().get(username) ?? []) {
      if (this.#keyWithin(k, doc, act)) return false;
    }
    return true;
  }

  /** Public re-read from DB (for code paths that bypass the ORM hooks). */
  async reload(username) {
    await this.#reload(username);
    this.#emitUpdate(username);
  }

  async reloadRole(roleName) {
    await this.#reloadRole(roleName);
  }

  /* ------------------------------------------------------- role includes */

  /**
   * Roles and what each includes: Role → Role Include (child rows). A role
   * holds its own grants plus those of every role it includes, transitively.
   * Cached per tenant; Role saves/deletes drop it (#registerHooks).
   */
  async #roleGraph() {
    const t = this.#tenant();
    const cached = this.#roleGraphByTenant.get(t);
    if (cached) return cached;

    const graph = new Map();
    const roles = await loopar.db.getAll('Role', ['id', 'name', 'disabled']);
    const byId = new Map();
    for (const r of roles) {
      graph.set(r.name, { disabled: loopar.utils.trueValue(r.disabled), includes: [] });
      byId.set(String(r.id), r.name);
    }
    // The child table doesn't exist until loopar is updated: no includes yet.
    const rows = loopar.getRef('Role Include')
      ? await loopar.db.getAll('Role Include', ['parent_id', 'role'], { parent_document: 'Role' }).catch(() => [])
      : [];
    for (const { parent_id, role } of rows) {
      const parent = byId.get(String(parent_id));
      if (parent && role && role !== parent) graph.get(parent)?.includes.push(role);
    }
    this.#roleGraphByTenant.set(t, graph);
    return graph;
  }

  /**
   * Every role reached from `names` through includes, the roles themselves
   * first. A disabled role grants nothing, so neither do the roles it
   * includes through it (they may still come in through another path).
   * Cycles are cut by the visited set.
   */
  expandRoles(names, graph) {
    const out = [];
    const seen = new Set();
    const queue = [...names];
    while (queue.length) {
      const name = queue.shift();
      if (seen.has(name)) continue;
      seen.add(name);
      const node = graph.get(name);
      if (!node || node.disabled) continue;
      out.push(name);
      queue.push(...node.includes);
    }
    return out;
  }

  /** The role itself and every role that includes it, directly or not. */
  rolesIncluding(name, graph) {
    const out = new Set([name]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const [role, node] of graph) {
        if (out.has(role)) continue;
        if (node.includes.some(r => out.has(r))) { out.add(role); grew = true; }
      }
    }
    return out;
  }

  /**
   * A role was saved or deleted: its includes or its disabled flag may have
   * changed. The graph is read again and every holder of the role — directly
   * or through a role that includes it, before or after the change — too.
   */
  async roleChanged(roleName) {
    // While installing, tables may not exist yet; the build that ends every
    // install boots the manager again (fresh graph, every user reloaded).
    if (loopar.installing) { this.#roleGraphByTenant.delete(this.#tenant()); return; }
    const holders = this.rolesIncluding(roleName, await this.#roleGraph());
    this.#roleGraphByTenant.delete(this.#tenant());
    for (const r of this.rolesIncluding(roleName, await this.#roleGraph())) holders.add(r);
    await this.#reloadRoles(holders);
  }

  /** Role graph for callers outside (Role validation, the permission manager). */
  async roleGraph() {
    return await this.#roleGraph();
  }

  /**
   * Include path from `role` down to `target` (["Flooring Manager",
   * "Billing Manager"]), or null. For "via" labels in the permission manager.
   */
  includePath(role, target, graph) {
    const prev = new Map([[role, null]]);
    const queue = [role];
    while (queue.length) {
      const name = queue.shift();
      if (name === target) {
        const path = [];
        for (let n = name; n !== null; n = prev.get(n)) path.unshift(n);
        return path;
      }
      const node = graph.get(name);
      if (!node || node.disabled) continue;
      for (const r of node.includes) if (!prev.has(r)) { prev.set(r, name); queue.push(r); }
    }
    return null;
  }

  /* ---------------------------------------------------------- link reads */

  /**
   * Entities each document links to through its connection fields,
   * including the ones of its child tables (form_table rows).
   */
  #linkMap() {
    const t = this.#tenant();
    const refs = loopar.getRefs() ?? {};
    const cached = this.#linkMapByTenant.get(t);
    if (cached && cached.refs === refs) return cached.links;

    const direct = (ref: EntityRef | undefined) => {
      const out = { links: new Set(), children: new Set() };
      for (const meta of Object.values(ref?.__FIELD_META__ ?? {})) {
        if (!meta?.options) continue;
        if (meta.element === 'connection') out.links.add(meta.options);
        else if (meta.element === 'form_table') out.children.add(meta.options);
      }
      return out;
    };

    const links = new Map();
    for (const ref of Object.values(refs)) {
      if (ref.is_child) continue;
      const found = new Set();
      const seen = new Set();
      const queue = [ref];
      while (queue.length) {
        const r = queue.shift();
        if (!r || seen.has(r.__NAME__)) continue;
        seen.add(r.__NAME__);
        const { links: l, children } = direct(r);
        l.forEach(e => found.add(e));
        children.forEach(c => queue.push(loopar.getRef(c as string)));
      }
      found.delete(ref.__NAME__);
      if (found.size) links.set(this.#buildKey(ref.__NAME__, '').slice(0, -1), found);
    }
    this.#linkMapByTenant.set(t, { refs, links });
    return links;
  }

  /** Documents a grant key reaches: one entity, a whole module or a whole app. */
  #documentsOfKey(docKey) {
    const refs = Object.values(loopar.getRefs() ?? {}).filter(r => !r.is_child && !r.is_storage);
    const norm = (v) => String(v ?? '').toLowerCase().replace(/[\s_-]/g, '');
    if (docKey.startsWith('app:')) {
      const app = docKey.slice(4);
      return refs.filter(r => String(r.__APP__ ?? '').toLowerCase().replaceAll(' ', '') === app).map(r => r.__NAME__);
    }
    if (docKey.startsWith('module:')) {
      const module = docKey.slice(7);
      return refs.filter(r => this.modulesOf(r.__NAME__).some(m => norm(m) === module)).map(r => r.__NAME__);
    }
    const ref = loopar.getRef(docKey);
    return ref && !ref.is_child && !ref.is_storage ? [ref.__NAME__] : [];
  }

  static LINK_SOURCE_ACTIONS = new Set(['*', 'view', 'list', 'create', 'update']);

  /**
   * Link reads (like Frappe's "Select"): whoever may see or write a
   * document may also search the documents it links to, so its connection
   * fields can be filled — `<linked>:search`, nothing else (opening the
   * linked record still needs its own grant). Not from portal grants: a
   * portal user only ever reaches its own subjects' records.
   * Returns Map(linked entity -> Set(source documents)).
   */
  linkReads(grants) {
    const links = this.#linkMap();
    const out = new Map();
    for (const [key, scope] of grants) {
      if (scope === SCOPE.PORTAL) continue;
      const i = key.lastIndexOf(':');
      const docKey = key.slice(0, i);
      const action = key.slice(i + 1);
      if (docKey === '*' || !PermissionManagerClass.LINK_SOURCE_ACTIONS.has(action)) continue;
      for (const doc of this.#documentsOfKey(docKey)) {
        for (const target of links.get(this.#buildKey(doc, '').slice(0, -1)) ?? []) {
          if (!out.has(target)) out.set(target, new Set());
          out.get(target).add(doc);
        }
      }
    }
    return out;
  }

  /** Submodules of a module, as listed in the built desk menu. */
  submodulesOf(moduleName) {
    for (const app of (loopar.deskMenu || [])) {
      const found = (app.modules || []).find(m => m.link === moduleName);
      if (found) return found.submodules || [];
    }
    return [];
  }

  canAccessModule(moduleName, username) {
    username = username ?? loopar.auth.user() ?? 'Guest';
    if (username === 'Administrator') return true;
    if (this.can(`Module:${moduleName}`, 'view', username)) return true;

    // A parent module is reachable through any document of its submodules.
    const keys = new Set([moduleName, ...this.submodulesOf(moduleName)].map(m => String(m).toLowerCase()));
    for (const ref of Object.values(loopar.getRefs() ?? {})) {
      if (!keys.has(String(ref.__MODULE__ ?? '').toLowerCase())) continue;
      if (ref.is_child) continue;
      const doc = ref.__NAME__;
      if (this.can(doc, 'list', username) || this.can(doc, 'view', username)) return true;
    }
    return false;
  }

  invalidate(username?: string | null) {
    if (username) {
      this.#store().delete(username);
      this.#denied().delete(username);
    } else {
      this.#store().clear();
      this.#denied().clear();
    }
  }

  async #reload(username) {
    if (username === 'Administrator') return;

    const userRoles = await loopar.db.getAll('User Role', ['role'], { user: username });
    const roleNames = this.expandRoles(userRoles.map(r => r.role), await this.#roleGraph());

    const rolePerms = roleNames.length > 0
      ? await loopar.db.getAll(
          'Permission',
          ['document', 'action', 'scope'],
          { relation: 'Role', relation_name: { [Op.in]: roleNames } }
        )
      : [];

    const userPerms = await loopar.db.getAll(
      'Permission',
      ['document', 'action', 'scope'],
      { relation: 'User', relation_name: username, deny: { [Op.ne]: 1 } }
    );

    const userDenies = await loopar.db.getAll(
      'Permission',
      ['document', 'action'],
      { relation: 'User', relation_name: username, deny: 1 }
    );

    const deniedSet = new Set<string>(
      userDenies.map(r => this.#buildKey(r.document, r.action))
    );

    const merged = new Map();

    for (const r of [...rolePerms, ...userPerms]) {
      const key = this.#buildKey(r.document, r.action);
      if (deniedSet.has(key)) continue;
      const scope = storedScope(r.scope);
      if (!scope) continue;
      merged.set(key, widest(merged.get(key), scope));
    }

    for (const target of this.linkReads(merged).keys()) {
      const key = this.#buildKey(target, 'search');
      if (!deniedSet.has(key)) merged.set(key, SCOPE.ALL);
    }

    this.#store().set(username, merged);
    this.#denied().set(username, deniedSet);
  }

  async #reloadRole(roleName) {
    await this.#reloadRoles(this.rolesIncluding(roleName, await this.#roleGraph()));
  }

  /** Read again every holder of these roles. */
  async #reloadRoles(roleNames) {
    const names = [...roleNames];
    if (!names.length) return;
    const rows = await loopar.db.getAll('User Role', ['user'], { role: { [Op.in]: names } });
    const users = [...new Set(rows.map(r => r.user))];
    await Promise.all(users.map(async (user) => {
      await this.#reload(user);
      this.#emitUpdate(user);
    }));
  }

  // Coalesced per tenant: an install or uninstall changes hundreds of
  // permission rows in a burst, and each change used to broadcast on its own
  // (every open page re-read its permissions hundreds of times). One event
  // shortly after the burst settles is enough.
  #emitTimers = new Map();

  #emitUpdate(username) {
    const tenant = loopar.tenantId ?? null;
    if (this.#emitTimers.has(tenant)) return;
    // Timers keep the async context: the emit lands in this tenant.
    this.#emitTimers.set(tenant, setTimeout(() => {
      this.#emitTimers.delete(tenant);
      loopar.emit(`permissionsChanged`);
      // Several cores: each holds its own copy of the grants.
      broadcast('permissions:changed', tenant);
    }, PERMISSIONS_EMIT_DELAY_MS));
  }

  async boot() {
    this.#registerHooks();
    this.#roleGraphByTenant.delete(this.#tenant());
    await this.loadPublicActions();
    await this.loadRestrictedActions();
    await this.refreshAllActions();

    const users = await loopar.db.getAll('User', ['name'], { disabled: 0 });
    await Promise.all(users.map(({ name }) => this.#reload(name)));
  }

  /**
   * Another core changed grants or roles of the current tenant: read again
   * the users this core holds and the role graph (no broadcast back). After
   * an app change (`actions`), the scanned actions too.
   */
  async refreshHere({ actions = false } = {}) {
    if (loopar.installing) return;
    this.#roleGraphByTenant.delete(this.#tenant());
    if (actions) {
      await this.loadPublicActions();
      await this.loadRestrictedActions();
      await this.refreshAllActions();
    }
    await Promise.all([...this.#store().keys()].map((name) => this.#reload(name)));
  }

  async loadPublicActions() {
    const raw = await ActionScanner.getPublicActions();
    this.#publicByTenant.set(this.#tenant(), new Set(
      raw.map(({ document, action }) => this.#buildKey(document, action))
    ));
  }

  async loadRestrictedActions() {
    const raw = await ActionScanner.getRestrictedActions();
    this.#restrictedByTenant.set(this.#tenant(), new Set(
      raw.map(({ document, action }) => this.#buildKey(document, action))
    ));
  }

  /** Restricted actions of a document (Installer names them for the app's Manager). */
  async restrictedActionsOf(documents) {
    const wanted = new Set(documents.map(d => this.#buildKey(d, '').slice(0, -1)));
    return (await ActionScanner.getRestrictedActions())
      .filter(({ document }) => wanted.has(this.#buildKey(document, '').slice(0, -1)));
  }

  async refreshAllActions() {
    this.#allActionsByTenant.set(this.#tenant(), await ActionScanner.getAllActions());
  }

  async getAllActions() {
    const t = this.#tenant();
    if (!this.#allActionsByTenant.get(t)?.length) await this.refreshAllActions();
    return [...(this.#allActionsByTenant.get(t) ?? [])];
  }

  /**
   * Snapshot for the client. `private` keeps its shape (array of permKeys)
   * so existing consumers keep working; `scopes` adds { permKey: scope } for
   * keys granted with a narrowing scope ('own' | 'portal') — a key absent
   * from `scopes` is 'all'.
   */
  /**
   * The client only knows literal keys (it has no document → app map), so
   * app-level grants (`app:<app>:<action>`) are expanded here into one key
   * per document of that app. Widest scope wins when a document already has
   * its own key.
   */
  #expandAppGrants(grants) {
    const out = new Map(grants);
    for (const [k, s] of grants) {
      const m = /^(app|module):([^:]+):(.+)$/.exec(k);
      if (!m) continue;
      const [, , , action] = m;
      for (const doc of this.#documentsOfKey(k.slice(0, k.lastIndexOf(':')))) {
        const key = this.#buildKey(doc, action);
        out.set(key, widest(out.get(key), s));
      }
    }
    return out;
  }

  getPermissions(username) {
    username = username ?? loopar.auth.user() ?? 'Guest';
    const isAdmin = username === 'Administrator';
    const grants = isAdmin ? null : this.#expandAppGrants(this.#store().get(username) ?? new Map());

    const scopes: Record<string, string> = {};
    if (grants) {
      for (const [k, s] of grants as Map<string, string>) if (s !== SCOPE.ALL) scopes[k] = s;
    }

    return {
      public:  compactKeys(this.#public()),
      private: isAdmin ? null : [...grants.keys()],
      // Source-locked writes are denied for every user, the Administrator included.
      denied:  [...(isAdmin ? [] : [...(this.#denied().get(username) ?? [])]), ...sourceLockedKeys()],
      // Keys only `*:*` or their own grant reach (the client mirrors scope()).
      restricted: compactKeys(this.#restricted()),
      scopes,
    };
  }
}

/**
 * Permission keys (`doc:action`) packed for the wire as `[[docs], [actions]]`
 * pairs, one per group of documents sharing the same actions. Most entities
 * expose the same inherited public actions, so the list shrinks several times
 * (it travels in every page). The client expands it (auth-context `expandKeys`).
 */
export function compactKeys(keys) {
  const byDoc = new Map();
  for (const key of keys) {
    const i = key.lastIndexOf(':');
    const doc = key.slice(0, i);
    if (!byDoc.has(doc)) byDoc.set(doc, []);
    byDoc.get(doc).push(key.slice(i + 1));
  }

  const groups = new Map();
  for (const [doc, actions] of byDoc) {
    const id = actions.sort().join(',');
    if (!groups.has(id)) groups.set(id, [[], actions]);
    groups.get(id)[0].push(doc);
  }
  return [...groups.values()];
}

export const PermissionManager = new PermissionManagerClass();

onCluster('permissions:changed', async (tenant: string | null) => {
  if (!tenant) return;
  await requestContext.run({ tenant: { name: tenant } }, async () => {
    const { getTenantInstance } = await import('../loopar.ts');
    if (getTenantInstance(tenant)) await PermissionManager.refreshHere();
  });
});
