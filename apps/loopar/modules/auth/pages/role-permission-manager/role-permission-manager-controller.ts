'use strict';

import { PageController, loopar, BaseController, PermissionManager, ActionScanner, Op, SCOPE, normalizeScope, grantActor, userWithinReach, roleWithinReach } from 'loopar';
import WorkspaceController from 'loopar/core/controller/workspace-controller';

const SCOPE_RANK = { [SCOPE.OWN]: 1, [SCOPE.PORTAL]: 2, [SCOPE.ALL]: 3 };
/** Widest of two scopes, like PermissionManager ('portal' over 'own'). */
const widestScope = (a, b) => (SCOPE_RANK[a] >= SCOPE_RANK[b] ? a : b);

const getCommonActions = () => {
  return loopar.extractControllerMethods(BaseController).map(a => a.replace(/^(public)?action/i, ''))
}

// Catalog actions come Capitalized from the method names (actionList → "List")
// while grants may be stored lowercase (seeded roles, PermissionManager keys).
// Every key the client compares is `${document}:${action.toLowerCase()}`.
const permKey = (document, action): string => `${document}:${String(action ?? '').toLowerCase()}`;

async function onModel(model, data, assign) {
  if (assign) {
    if (await loopar.db.count(model, data) == 0) {
      await loopar.db.insertRow(model, { name: loopar.getUniqueKey(), ...data });
    }
  } else {
    await loopar.db.deleteWhere(model, data);
  }
}

async function getActions() {
  const base = await PermissionManager.getAllActions();
  const models = await loopar.db.getAll("Module", ["name", "app_name"]);

  return [
    ...base,
    ...models.map(m => ({ document: `Module:${m.name}`, app: m.app_name, action: "view" }))
  ];
}

/**
 * The catalog the signed-in user may hand out: what they hold themselves
 * (auth/grant-guard.ts). The rest isn't shown at all — not even as a
 * disabled cell: someone who can't give it needn't know it exists.
 */
async function grantableActions() {
  const all = await getActions();
  const actor = grantActor();
  if (!actor) return all;
  await PermissionManager.ensureLoaded(actor);
  return all.filter(c => PermissionManager.covers(actor, c.document, c.action));
}

const lc = v => String(v ?? '').toLowerCase();
const appOf = document => ActionScanner.getApp(document);
const moduleKey = m => lc(m).replace(/[\s_-]/g, '');
/** Is `document` (e.g. "Module:billing") the module grant of one of `modules`? */
const isModuleDoc = (document, modules) =>
  lc(document).startsWith('module:') && modules.some(m => moduleKey(m) === moduleKey(String(document).slice('module:'.length)));

/**
 * Every grant key that would cover (document, action), widest first:
 *   *:*  ·  *:action  ·  App:<app>:*  ·  App:<app>:action  ·  Doc:*  ·  Doc:action
 * Mirrors PermissionManager.scope().
 */
function coveringSpecs(document, action) {
  const app = appOf(document);
  const specs = [
    { document: '*', action: '*' },
    { document: '*', action },
  ];
  if (app) {
    specs.push({ document: `App:${app}`, action: '*' });
    specs.push({ document: `App:${app}`, action });
  }
  for (const m of PermissionManager.modulesOf(document)) {
    specs.push({ document: `Module:${m}`, action: '*' });
    specs.push({ document: `Module:${m}`, action });
  }
  specs.push({ document, action: '*' });
  specs.push({ document, action });
  return specs;
}

/** Rows of `relation`/`names` (deny = 0) that cover the cell, any granularity. */
async function coveringRows(relation, names, document, action) {
  const nameFilter = Array.isArray(names) ? { [Op.in]: names } : names;
  const rows = await loopar.db.getAll(
    'Permission',
    ['name', 'relation_name', 'document', 'action', 'scope'],
    { relation, relation_name: nameFilter, deny: { [Op.or]: [null, 0] } }
  );
  const key = (d, a) => (lc(d).startsWith('module:') ? `module:${moduleKey(String(d).slice(7))}` : lc(d)) + `:${lc(a)}`;
  const wanted = coveringSpecs(document, action).map(sp => key(sp.document, sp.action));
  return rows.filter(r => wanted.includes(key(r.document, r.action)));
}

/**
 * Make sure (document, action) is no longer covered by any wildcard grant of
 * `entity`, WITHOUT losing what the wildcard gave to other cells: each
 * wildcard is replaced by finer grants that leave this cell out.
 *   *:action        → App:<otherApp>:action for every other app
 *                     + Doc:action for the other documents of this app
 *   Module:<m>:*    → Doc:* for the other documents of the module
 *                     + Doc:<a> for this document's other actions
 *   Module:<m>:action → Doc:action for the other documents of the module
 *   App:<app>:*     → Doc:* for the other documents of the app
 *                     + Doc:<a> for this document's other actions
 *   App:<app>:action→ Doc:action for the other documents of the app
 *   Doc:*           → Doc:<a> for the other actions
 *   *:*             → refused (remove that grant explicitly)
 * Returns the rows that were replaced.
 */
async function uncoverCell(mode, entity, document, action) {
  const rows = await coveringRows(mode, entity, document, action);
  const catalog = await getActions();
  const app = appOf(document);
  const base = { relation: mode, relation_name: entity, deny: 0 };
  const replaced = [];

  const add = async (doc, act, scope) => {
    const where = { ...base, document: doc, action: act };
    if (await loopar.db.count('Permission', where)) return;
    await loopar.db.insertRow('Permission', { name: loopar.getUniqueKey(), ...where, scope: scope ?? 'all' });
  };

  for (const row of rows) {
    const d = lc(row.document), a = lc(row.action);
    const isExact = d === lc(document) && a === lc(action);
    if (isExact) continue;

    const scope = normalizeScope(row.scope);

    if (d === '*' && a === '*') {
      loopar.throw(`${entity} has the global "*:*" grant — remove it first to narrow permissions.`);
    }

    if (d === '*') {                                   // *:action
      const apps = [...new Set(catalog.map(c => c.app).filter(Boolean))];
      for (const other of apps) if (other !== app) await add(`App:${other}`, row.action, scope);
      for (const c of catalog) {
        if (c.app === app && c.document !== document && lc(c.action) === a) await add(c.document, c.action, scope);
      }
    } else if (d === lc(`App:${app}`) && a === '*') {  // App:app:*
      const docs = [...new Set(catalog.filter(c => c.app === app).map(c => c.document))];
      for (const other of docs) if (other !== document) await add(other, '*', scope);
      for (const c of catalog) {
        if (c.document === document && lc(c.action) !== lc(action)) await add(document, c.action, scope);
      }
    } else if (d === lc(`App:${app}`)) {               // App:app:action
      for (const c of catalog) {
        if (c.app === app && c.document !== document && lc(c.action) === a) await add(c.document, c.action, scope);
      }
    } else if (isModuleDoc(row.document, PermissionManager.modulesOf(document))) {
      const m = String(row.document).slice('module:'.length);
      const inModule = c => !lc(c.document).startsWith('module:') && PermissionManager.modulesOf(c.document).some(x => moduleKey(x) === moduleKey(m));
      if (a === '*') {                                 // Module:m:*
        const docs = [...new Set(catalog.filter(inModule).map(c => c.document))];
        for (const other of docs) if (other !== document) await add(other, '*', scope);
        for (const c of catalog) {
          if (c.document === document && lc(c.action) !== lc(action)) await add(document, c.action, scope);
        }
      } else {                                         // Module:m:action
        for (const c of catalog) {
          if (inModule(c) && c.document !== document && lc(c.action) === a) await add(c.document, c.action, scope);
        }
      }
    } else if (a === '*') {                            // Doc:*
      for (const c of catalog) {
        if (c.document === document && lc(c.action) !== lc(action)) await add(document, c.action, scope);
      }
    }

    await loopar.db.deleteRow('Permission', row.name);
    replaced.push(row);
  }

  return replaced;
}

export default class RolePermissionManagerController extends PageController {
  static freeActions=["getOwnPermissions"]

  /**
   * Changes go through #mutate: one transaction (a refused row halfway —
   * auth/grant-guard.ts — leaves nothing half done), and what a ROLE gives
   * is edited only by who may edit roles (`update` on Role): a role reaches
   * everyone who holds it.
   */
  async #mutate(mode, fn) {
    const actor = grantActor();
    if (actor && mode === 'Role' && !PermissionManager.can('Role', 'update', actor)) {
      loopar.throw({ code: 403, title: 'Not allowed', message: "You can't change what a role grants." });
    }
    return await loopar.db.withTransaction(fn);
  }

  async actionToggle() { return this.#mutate(this.body?.mode ?? 'Role', () => this.#toggle()); }
  async actionToggleAll() { return this.#mutate(this.body?.mode ?? 'Role', () => this.#toggleAll()); }
  async actionToggleCol() { return this.#mutate(this.body?.mode ?? 'Role', () => this.#toggleCol()); }
  async actionSetScope() { return this.#mutate(this.body?.mode ?? 'Role', () => this.#setScope()); }
  async actionToggleApp() { return this.#mutate(this.body?.mode ?? 'Role', () => this.#toggleApp()); }
  async actionResetRole() { return this.#mutate('Role', () => this.#resetRole()); }
  async actionClearOverrides() { return this.#mutate('User', () => this.#clearOverrides()); }
  async actionToggleUserRole() { return this.#mutate('User', () => this.#toggleUserRole()); }
  async actionView() {
    const { role="core", user, preloaded } = this.query;

    if (!user) {
      let assigned = await loopar.db.getAll(
        'Permission',
        ['document', 'action'],
        { relation: 'Role', relation_name: role }
      );
      assigned = assigned.map(r => permKey(r.document, r.action));

      if (preloaded) return assigned;

      const roles = await loopar.db.getAll("Role", ['name'], { disabled: 0 });
      const view = await loopar.getDocument("Role Permission Manager");
      /* view.roles = roles;
      view.role = role;
      view.permissions = assigned; */
      return this.render(view, {roles, role, permissions: assigned});
    }

    const userRoles = await loopar.db.getAll('User Role', ['role'], { user });

    const rolePerms = userRoles.length > 0
      ? await loopar.db.getAll(
          'Permission',
          ['document', 'action'],
          { relation: 'Role', relation_name: { [Op.in]: userRoles.map(r => r.role) } }
        )
      : [];

    const userPerms = await loopar.db.getAll(
      'Permission',
      ['document', 'action'],
      { 
        relation: 'User', 
        relation_name: user, 
        deny: { [Op.or]: [null, 0] }
      }
    );

    const userDenies = await loopar.db.getAll(
      'Permission',
      ['document', 'action'],
      { relation: 'User', relation_name: user, deny: 1 }
    );

    const deniedSet = new Set<string>(userDenies.map(r => permKey(r.document, r.action)));
    const deniedDocs = new Set(
      userDenies
        .filter(r => r.action === '*')
        .map(r => r.document)
    );
    const denyAll = deniedSet.has('*:*');
    const directSet = new Set<string>(userPerms.map(r => permKey(r.document, r.action)));
    const fromRoles = rolePerms
      .map(r => permKey(r.document, r.action))
      .filter(key => {
        if (denyAll) return false;
        const [doc] = key.split(':');
        return !deniedSet.has(key) && !deniedDocs.has(doc);
      });
    const fromUser = [...directSet].filter(key => {
      if (denyAll) return false;
      const [doc] = key.split(':');
      return !deniedSet.has(key) && !deniedDocs.has(doc);
    });

    const assigned = [...new Set([...fromRoles, ...fromUser])];

    if (preloaded) return assigned;

    const roles = await loopar.db.getAll("Role", ['name'], { disabled: 0 });
    const view = await loopar.getDocument("Role Permission Manager");
    /* view.roles = roles;
    view.role = role;
    view.user = user;
    view.permissions = assigned; */
    return this.render(view, {roles, role, user, permissions: assigned});
  }

  async actionGetEntities(){
    const {mode} = this.query;
    const actor = grantActor();
    const ownUsers = actor && mode === 'User' && PermissionManager.scope('User', 'list', actor) === SCOPE.OWN;
    const rows = await loopar.db.getAll(mode, ["name"], ownUsers ? { __created_by__: actor } : null);
    if (!actor || (mode !== 'Role' && mode !== 'User')) return rows;
    const reach = mode === 'Role' ? roleWithinReach : userWithinReach;
    const ok = await Promise.all(rows.map(r => r.name !== actor && reach(actor, r.name)));
    return rows.filter((_, i) => ok[i]);
  }

  async actionGetAllPerms() {
    const allPerms = await grantableActions();

    const grouped = {};
    for (const { document, action, app } of allPerms) {
      const appKey = app || 'Core';
      if (!grouped[appKey]) grouped[appKey] = {};
      if (!grouped[appKey][document]) grouped[appKey][document] = [];
      grouped[appKey][document].push(action);
    }

    // What a signed-in user below *:* may give at app level (the "Whole app"
    // row) and on a whole document (its "All" button): null = everything.
    const actor = grantActor();
    let appGrants = null, wholeDocs = null;
    if (actor) {
      appGrants = {};
      for (const app of Object.keys(grouped)) {
        appGrants[app] = ['*', ...getCommonActions()].filter(a => PermissionManager.covers(actor, `App:${app}`, a));
      }
      wholeDocs = [...new Set(allPerms.map(c => c.document))].filter(d => PermissionManager.covers(actor, d, '*'));
    }

    // What the signed-in user may do with roles and users from this page.
    const can = (doc, action) => !actor || PermissionManager.can(doc, action, actor);
    const abilities = { editRoles: can('Role', 'update'), createRoles: can('Role', 'create'), createUsers: can('User', 'create') };

    return { grouped, commonActions: getCommonActions(), appGrants, wholeDocs, abilities };
  }

  async #toggle() {
    const { mode = "Role", entity, document, action, assign } = this.body || {};

    if (!entity || !document || !action) {
      loopar.throw(`${mode}, document and action are required`);
    }
  
    const whereBase = {
      relation: mode,
      relation_name: entity,
      document,
      action
    };
  
    let roles = [];
    if (mode === "User") {
      roles = (await loopar.db.getAll('User Role', ['role'], { user: entity }))
        .map(r => r.role);
    }
  
    // Coverage at any granularity (exact, Doc:*, App:x:*, *:action, *:*).
    const comesFromRole = mode === "User" && roles.length
      ? (await coveringRows('Role', roles, document, action)).length > 0
      : false;

    const direct = await coveringRows(mode, entity, document, action);
    const hasDirectAllow = direct.length > 0;

    const hasDeny = await loopar.db.count('Permission', {
      ...whereBase,
      deny: 1
    });
  
    if (assign) {
      if (hasDeny) {
        await loopar.db.deleteWhere('Permission', {
          ...whereBase,
          deny: 1
        });
      }
  
      if (!comesFromRole && !hasDirectAllow) {
        await onModel("Permission", {
          ...whereBase,
          deny: 0
        }, true);
      }
    } else {
      if (hasDirectAllow) {
        // Split any wildcard so the other cells keep their grant, then drop
        // the exact one.
        await uncoverCell(mode, entity, document, action);
        await loopar.db.deleteWhere('Permission', { ...whereBase, deny: 0 });
      }

      if (mode === "User" && comesFromRole && !hasDeny) {
        await onModel("Permission", {
          ...whereBase,
          deny: 1
        }, true);
      }
    }
  
    if (mode === "Role") await this._invalidateRoleUsers(entity);
    else await PermissionManager.reload(entity);
  
    return this.success(
      `${action} was ${assign ? 'assigned' : 'removed'} to ${
        mode === 'Role' ? 'Role.' + entity : 'User.' + entity
      }`,
      { notify: { type: assign ? 'success' : 'warning' } }
    );
  }

  async #toggleAll() {
    const { mode = "Role", entity, document, assign } = this.body || {};
    if (!entity || !document) return this.error(`${mode} and document are required`);
  
    if (mode === "Role") {
      if (!assign) {
        // Split *:action / App:x:* grants that cover this document's cells.
        const catalog = await getActions();
        for (const { action } of catalog.filter(c => c.document === document)) {
          await uncoverCell(mode, entity, document, action);
        }
      }
      await loopar.db.deleteWhere('Permission', { relation: mode, relation_name: entity, document });
      if (assign) {
        await loopar.db.insertRow('Permission', {
          name: loopar.getUniqueKey(),
          relation: mode, relation_name: entity, document, action: '*', deny: 0
        });
      }
      await this._invalidateRoleUsers(entity);
    } else {
      await loopar.db.deleteWhere('Permission', { relation: mode, relation_name: entity, document });
  
      if (assign) {
        await loopar.db.insertRow('Permission', {
          name: loopar.getUniqueKey(),
          relation: mode, relation_name: entity, document, action: '*', deny: 0
        });
      } else {
        const roles = (await loopar.db.getAll('User Role', ['role'], { user: entity })).map(r => r.role);
        const comesFromRole = roles.length
          ? await loopar.db.count('Permission', {
              relation: 'Role',
              relation_name: { [Op.in]: roles },
              document
            })
          : 0;

        if (comesFromRole) {
          await loopar.db.insertRow('Permission', {
            name: loopar.getUniqueKey(),
            relation: mode, relation_name: entity, document, action: '*', deny: 1
          });
        }
      }
    }
  
    if (mode === "User") await PermissionManager.reload(entity);
    return this.success(`All permissions ${assign ? 'assigned' : 'removed'}`, {
      notify: { type: assign ? 'success' : 'warning' }
    });
  }
  
  async #toggleCol() {
    const { mode = "Role", entity, app, action, assign } = this.body || {};
    if (!entity || !action) loopar.throw('entity and action are required');
  
    let perms = await grantableActions();
    perms = app
      ? perms.filter(p => p.app === app && p.action === action)
      : perms.filter(p => p.action === action);
  
    const roles = mode === "User"
      ? (await loopar.db.getAll('User Role', ['role'], { user: entity })).map(r => r.role)
      : [];

    for (const { document } of perms) {
      if (mode === "Role") {
        if (assign) {
          const covered = (await coveringRows(mode, entity, document, action)).length > 0;
          if (!covered) {
            await onModel("Permission", { relation: mode, relation_name: entity, document, action, deny: 0 }, true);
          }
        } else {
          await uncoverCell(mode, entity, document, action);
          await loopar.db.deleteWhere('Permission', { relation: mode, relation_name: entity, document, action, deny: 0 });
        }
      } else {
        await loopar.db.deleteWhere('Permission', {
          relation: mode, relation_name: entity, document, action
        });
  
        if (assign) {
          await onModel("Permission", { relation: mode, relation_name: entity, document, action, deny: 0 }, true);
        } else {
          const comesFromRole = roles.length
            ? (await coveringRows('Role', roles, document, action)).length > 0
            : false;
  
          if (comesFromRole) {
            await onModel("Permission", { relation: mode, relation_name: entity, document, action, deny: 1 }, true);
          }
        }
      }
    }
  
    if (mode === "Role") await this._invalidateRoleUsers(entity);
    else await PermissionManager.reload(entity);
    return this.success(
      `${action} was ${assign ? 'assigned to' : 'removed from'} all Documents`,
      { notify: { type: assign ? 'success' : 'warning' } }
    );
  }

  /**
   * Set the scope ('all' | 'own' | 'portal') of one grant. Only direct grants of the
   * given relation are touched (a User can't narrow what a Role gives).
   * The cell may be covered by a wildcard grant; in that case the wildcard
   * row is the one that changes (and the response says which).
   */
  async #setScope() {
    const { mode = "Role", entity, document, action, scope = "all" } = this.body || {};
    if (!entity || !document || !action) loopar.throw(`${mode}, document and action are required`);
    const value = normalizeScope(scope);

    const candidates = [
      { document, action },
      { document, action: '*' },
      { document: '*', action },
      { document: '*', action: '*' },
    ];

    let target = null;
    let rows = [];
    for (const c of candidates) {
      rows = await loopar.db.getAll('Permission', ['name'], {
        relation: mode, relation_name: entity, deny: 0, ...c
      });
      if (rows.length) { target = c; break; }
    }
    if (!target) loopar.throw(`No direct grant covers ${document}:${action} for ${mode}.${entity}`);

    for (const { name } of rows) {
      await loopar.db.setValue('Permission', 'scope', value, name);
    }

    if (mode === "Role") await PermissionManager.reloadRole(entity);
    else await PermissionManager.reload(entity);

    const key = `${target.document}:${target.action}`;
    return this.success(`${key} scope set to ${value}`, { key, scope: value, notify: { type: 'success' } });
  }

  /**
   * Drop every direct row (grants AND denies) of a user, leaving only what
   * its roles provide. The fix for a user that accumulated denies while
   * experimenting in the grid.
   */
  async #clearOverrides() {
    const { user } = this.body || {};
    if (!user) loopar.throw('user is required');
    const rows = await loopar.db.getAll('Permission', ['name'], { relation: 'User', relation_name: user });
    for (const { name } of rows) await loopar.db.deleteRow('Permission', name);
    await PermissionManager.reload(user);
    return this.success(`${rows.length} override(s) removed for ${user}`, { removed: rows.length, notify: { type: 'warning' } });
  }

  /**
   * Reset a role to what its app defines (convention defaults + `static
   * roles` of apps/<app>/installer.js). Custom roles have no definition and
   * are refused. Users assigned to the role are untouched.
   */
  async #resetRole() {
    const { role } = this.body || {};
    if (!role) loopar.throw('role is required');

    const app = await loopar.db.getValue('Role', 'app', role, { ifNotFound: null });
    const installer = await loopar.getInstaller(app);
    if (!installer) loopar.throw(`Role "${role}" belongs to app "${app || '?'}", which has no installer to reset from.`);

    const def = await installer.resetRole(role);
    if (!def) loopar.throw(`Role "${role}" is not defined by app "${app}" — it is a custom role; edit its grants in the grid.`);

    await PermissionManager.reloadRole(role);
    return this.success(`${role} reset to its ${def.grants?.length ?? 0} default grant(s)`, { grants: def.grants?.length ?? 0, notify: { type: 'success' } });
  }

  async actionGetUserRoles() {
    const { user } = this.query;
    return await loopar.db.getAll("User Role", ["role"], { user });
  }

  async #toggleUserRole() {
    const { user, role, assign } = this.body || {};
    if (!user || !role) loopar.throw('user and role are required');

    await onModel("User Role", { user, role }, assign);
    await PermissionManager.reload(user);

    return this.success(
      `Role ${role} ${assign ? 'assigned to' : 'removed from'} ${user}`,
      { notify: { type: assign ? 'success' : 'warning' } }
    );
  }

  /** Re-read from DB for every user of the role (db.* writes bypass ORM hooks). */
  async _invalidateRoleUsers(role) {
    await PermissionManager.reloadRole(role);
  }

  async actionGetUsers() {
    return await loopar.db.getAll("User", ["name"]);
  }

  /**
   * Subjects for the rail: roles grouped (system / per app / custom) with
   * grant + user counts, and desk users. One call, cheap enough.
   */
  async actionGetSubjects() {
    const roles = await loopar.db.getAll("Role", ["name", "app", "description", "is_system_role", "disabled"]);
    const grants = await loopar.db.getAll("Permission", ["relation_name"], { relation: "Role" });
    const userRoles = await loopar.db.getAll("User Role", ["user", "role"]);
    const users = await loopar.db.getAll("User", ["name", "email", "user_type", "disabled", "__created_by__"], { disabled: 0 });

    const grantCount = {}, userCount = {};
    for (const g of grants) grantCount[g.relation_name] = (grantCount[g.relation_name] ?? 0) + 1;
    for (const ur of userRoles) userCount[ur.role] = (userCount[ur.role] ?? 0) + 1;

    const graph = await PermissionManager.roleGraph();
    const includedBy = {};
    for (const [name, node] of graph) for (const inc of node.includes) (includedBy[inc] ??= []).push(name);

    const BASE = new Set(["System Manager", "Desk User", "Web User"]);
    const out = roles.map(r => ({
      name: r.name,
      app: r.app || null,
      description: r.description || "",
      system: Number(r.is_system_role) === 1,
      disabled: Number(r.disabled) === 1,
      group: BASE.has(r.name) || (r.app === "loopar" && Number(r.is_system_role) === 1)
        ? "system"
        : (Number(r.is_system_role) === 1 && r.app ? r.app : "custom"),
      grants: grantCount[r.name] ?? 0,
      users: userCount[r.name] ?? 0,
      includes: graph.get(r.name)?.includes ?? [],
      includedBy: includedBy[r.name] ?? [],
    }));

    // Only who the signed-in user may manage: roles and users within their
    // reach (auth/grant-guard.ts), never themselves.
    const actor = grantActor();
    let roleList = out, userList = users.filter(u => u.name !== "Administrator");
    if (actor) {
      const roleOk = await Promise.all(out.map(r => roleWithinReach(actor, r.name)));
      roleList = out.filter((_, i) => roleOk[i]);
      // Scope 'own' on User: only the accounts this user created.
      const own = PermissionManager.scope("User", "list", actor) === SCOPE.OWN;
      if (own) userList = userList.filter(u => u.__created_by__ === actor);
      const userOk = await Promise.all(userList.map(u => u.name !== actor && userWithinReach(actor, u.name)));
      userList = userList.filter((_, i) => userOk[i]);
      const visible = new Set(roleList.map(r => r.name));
      roleList = roleList.map(r => ({ ...r, includes: r.includes.filter(n => visible.has(n)), includedBy: r.includedBy.filter(n => visible.has(n)) }));
    }

    return {
      roles: roleList,
      users: userList.map(u => ({
        name: u.name, email: u.email || "", type: u.user_type || "System",
        roles: userRoles.filter(ur => ur.user === u.name).map(ur => ur.role),
      })),
    };
  }

  /**
   * App-level grant (`App:<app>` document): the "whole app" row of the grid.
   * action '*' or a single action; assign creates/removes that one row.
   */
  async #toggleApp() {
    const { mode = "Role", entity, app, action = "*", assign, scope = "all" } = this.body || {};
    if (!entity || !app) loopar.throw("entity and app are required");
    const where = { relation: mode, relation_name: entity, document: `App:${app}`, action };

    if (assign) {
      await loopar.db.deleteWhere("Permission", { ...where, deny: 1 });
      if (!(await loopar.db.count("Permission", { ...where, deny: 0 }))) {
        await loopar.db.insertRow("Permission", {
          name: loopar.getUniqueKey(), ...where, deny: 0, app,
          scope: normalizeScope(scope),
        });
      }
    } else {
      await loopar.db.deleteWhere("Permission", { ...where, deny: 0 });
    }

    if (mode === "Role") await this._invalidateRoleUsers(entity);
    else await PermissionManager.reload(entity);

    return this.success(`App:${app}:${action} ${assign ? "granted" : "removed"}`, { notify: { type: assign ? "success" : "warning" } });
  }

  /**
   * Everything the grid needs to paint one subject, keyed by
   * `document:action(lowercase)` exactly as stored (wildcards included —
   * the client expands `*`, `App:<app>`, `Module:<module>` and `Doc:*`):
   *   direct     – keys granted to the subject itself
   *   inherited  – { key: [source, ...] } keys that come from roles: the
   *                user's roles, or the roles a role includes. A source is
   *                the include path ("Flooring Manager → Projects Manager").
   *   denied     – keys the user explicitly denies (User mode only)
   *   scopes     – { key: 'own' | 'portal' } for narrowed grants
   *   modules    – { document: [module, parent module] } for `Module:` keys
   *   restricted – keys no wildcard reaches (only `*:*` or the key itself)
   *   linkReads  – { 'Doc:search': [documents linking to Doc] } searches
   *                granted because the subject may see a linking document
   *   assigned   – flat union (kept for existing consumers)
   */
  async actionGetResolvedPermissions() {
    const { role = "core", user } = this.query ?? {};
    const F = ['document', 'action', 'scope', 'relation_name'];
    // Widest scope per key wins (a key absent from `scopes` is 'all').
    const scopesOf = rows => {
      const out = {};
      for (const r of rows) {
        const k = permKey(r.document, r.action);
        out[k] = k in out ? widestScope(out[k], normalizeScope(r.scope)) : normalizeScope(r.scope);
      }
      return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== SCOPE.ALL));
    };
    const allow = { [Op.or]: [null, 0] };
    const graph = await PermissionManager.roleGraph();

    // Roles behind the subject (the role's includes, or the user's roles and
    // theirs), each with the path that brings it in.
    const sourcesOf = (roots, { self = null }: Record<string, any> = {}) => {
      const paths = new Map();
      for (const root of roots) {
        for (const name of PermissionManager.expandRoles([root], graph)) {
          if (name === self || paths.has(name)) continue;
          paths.set(name, (PermissionManager.includePath(root, name, graph) ?? [name]).join(' → '));
        }
      }
      return paths;
    };

    const inheritedFrom = async (paths) => {
      const names = [...paths.keys()];
      const rows = names.length
        ? await loopar.db.getAll('Permission', F, { relation: 'Role', relation_name: { [Op.in]: names }, deny: allow })
        : [];
      const inherited = {};
      for (const r of rows) {
        const k = permKey(r.document, r.action);
        const label = paths.get(r.relation_name) ?? r.relation_name;
        (inherited[k] ??= []).includes(label) || inherited[k].push(label);
      }
      return { rows, inherited };
    };

    let direct, inherited, denied = [], scopeRows;
    if (!user) {
      const own = await loopar.db.getAll('Permission', F, { relation: 'Role', relation_name: role, deny: allow });
      const from = await inheritedFrom(sourcesOf([role], { self: role }));
      direct = [...new Set(own.map(r => permKey(r.document, r.action)))];
      inherited = from.inherited;
      scopeRows = [...own, ...from.rows];
    } else {
      const userRoles = (await loopar.db.getAll('User Role', ['role'], { user })).map(r => r.role);
      const from = await inheritedFrom(sourcesOf(userRoles));
      const userPerms = await loopar.db.getAll('Permission', F, { relation: 'User', relation_name: user, deny: allow });
      const userDenies = await loopar.db.getAll('Permission', ['document', 'action'], { relation: 'User', relation_name: user, deny: 1 });
      denied = [...new Set(userDenies.map(r => permKey(r.document, r.action)))];
      direct = [...new Set(userPerms.map(r => permKey(r.document, r.action)))];
      inherited = from.inherited;
      scopeRows = [...from.rows, ...userPerms];
    }

    const scopes = scopesOf(scopeRows);
    const assigned = [...new Set([...Object.keys(inherited), ...direct])].filter(k => !denied.includes(k));

    // Same keys PermissionManager stores: lower case, no spaces.
    const norm = k => {
      const key = String(k).toLowerCase().replaceAll(' ', '');
      return key.startsWith('module:') ? key.replace(/[-_]/g, '') : key;
    };
    const grantMap = new Map();
    for (const k of assigned) {
      const scope = scopes[k] ?? SCOPE.ALL;
      grantMap.set(norm(k), scope);
    }
    const linkReads = {};
    for (const [target, sources] of PermissionManager.linkReads(grantMap)) {
      if (denied.includes(permKey(target, 'search'))) continue;
      linkReads[permKey(target, 'search')] = [...sources];
    }

    const modules = {};
    for (const ref of Object.values(loopar.getRefs() ?? {})) {
      if (ref.is_child || ref.is_storage) continue;
      const m = PermissionManager.modulesOf(ref.__NAME__);
      if (m.length) modules[ref.__NAME__] = m;
    }
    const restricted = [];
    for (const { document, action } of await ActionScanner.getRestrictedActions()) restricted.push(permKey(document, action));

    return { assigned, direct, inherited, denied, scopes, modules, restricted, linkReads };
  }

  /**
   * The signed-in user's permissions. With `menu`, also the desk menu and
   * search index built for them: after their permissions change, the open
   * desk redraws its sidebar from it (workspace-meta) without a page load.
   */
  async actionGetOwnPermissions(){
    const permissions = PermissionManager.getPermissions(loopar.auth.user());
    if (!loopar.utils.trueValue(this.query?.menu)) return permissions;
    return { ...permissions, desk_menu: await WorkspaceController.deskMenu() };
  }
}