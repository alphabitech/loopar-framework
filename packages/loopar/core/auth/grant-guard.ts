'use strict';

/**
 * Grant ceiling: nobody gives more than they hold.
 *
 * Whoever assigns roles or permissions (Auth Manager, User form, API,
 * imports, app code running in their request) is the actor:
 *
 *   1. They give only what they hold: a role whose grants (with the roles it
 *      includes) are all theirs, a permission they have at the same or a
 *      wider scope (PermissionManager.covers). Removing a deny gives too.
 *   2. Nothing on themselves: their own roles and grants are changed by
 *      someone else.
 *   3. Nothing on someone above them: a user or a role with any grant the
 *      actor lacks is out of reach (can't be edited, disabled, deleted, given
 *      or taken a role or a grant). The Administrator account is only the
 *      Administrator's.
 *
 * Enforced on the ORM write pipeline (KnexORM before* events of Permission,
 * User Role and Role Include), so every path goes through it, the direct
 * insertRow/deleteWhere writes of the Auth Manager included. Not checked:
 * the Administrator, writes with no signed-in user (installer, migrations,
 * jobs, a public signup), and code that runs `withSystemGrants` — a role
 * the app itself decides to give (e.g. the portal role of a customer
 * contact), not the person who triggered it.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { loopar } from '../loopar.js';
import { PermissionManager, SCOPE } from './PermissionManager.ts';
import { CREATED_BY_COLUMN } from '../global/audit.js';

const ADMIN = 'Administrator';
const bypass = new AsyncLocalStorage();

/** Runs `fn` as the system: role/grant writes inside it aren't checked against the signed-in user. */
export function withSystemGrants(fn) {
  return bypass.run(true, fn);
}

/** The signed-in user the ceiling applies to, or null when nothing is checked. */
export function grantActor() {
  if (bypass.getStore() === true || loopar.installing) return null;
  let name = null;
  try { name = loopar.auth.user(); } catch { name = null; }
  if (!name || name === 'Guest' || name === ADMIN) return null;
  return name;
}

const refuse = (message) => loopar.throw({ code: 403, title: 'Not allowed', message });
const isTrue = (v) => [1, '1', true, 'true'].includes(v);
const splitKey = (key: string): [string, string] => { const i = key.lastIndexOf(':'); return [key.slice(0, i), key.slice(i + 1)]; };

/** Does `actor` hold every grant of `username`? */
export async function userWithinReach(actor, username) {
  if (!actor || actor === ADMIN) return true;
  if (username === ADMIN) return false;
  await PermissionManager.ensureLoaded(actor);
  await PermissionManager.ensureLoaded(username);
  return PermissionManager.grantsOf(username)
    .every(({ key, scope }) => PermissionManager.covers(actor, ...splitKey(key), scope));
}

/** Does `actor` hold every grant `role` gives (with the roles it includes)? */
export async function roleWithinReach(actor, role) {
  if (!actor || actor === ADMIN) return true;
  await PermissionManager.ensureLoaded(actor);
  return (await PermissionManager.roleGrants(role))
    .every(({ document, action, scope }) => PermissionManager.covers(actor, document, action, scope));
}

/**
 * Refuses when `username` is out of the signed-in user's reach (rule 3), or
 * outside the accounts they manage: with `update` on User narrowed to 'own',
 * only those they created; without it, none.
 */
export async function assertUserReach(username, actor = grantActor()) {
  if (!actor || !username || username === actor) return;
  if (username === ADMIN) refuse('Only the Administrator can change the Administrator account.');
  if (!(await userWithinReach(actor, username))) {
    refuse(`You can't change ${username}: the account has permissions beyond yours.`);
  }
  const scope = PermissionManager.scope('User', 'update', actor);
  if (!scope) refuse(`You can't change ${username}: you don't manage users.`);
  if (scope === SCOPE.OWN) {
    const row = await loopar.db.qx()('User').where({ name: username }).first(CREATED_BY_COLUMN);
    if (row && row[CREATED_BY_COLUMN] !== actor) refuse(`You can't change ${username}: you only manage the accounts you created.`);
  }
}

/** Refuses when `role` gives something the signed-in user doesn't hold. */
export async function assertRoleReach(role, actor = grantActor(), message = null) {
  if (!actor || !role) return;
  if (!(await roleWithinReach(actor, role))) {
    refuse(message ?? `You can't change the role ${role}: it gives permissions beyond yours.`);
  }
}

// ── Write checks ──────────────────────────────────────────────────────────
async function checkPermission(row, op) {
  const actor = grantActor();
  if (!actor || !row) return;
  const relation = row.relation;
  if (relation !== 'User' && relation !== 'Role') return; // catalog rows

  if (relation === 'User') {
    if (row.relation_name === actor) refuse("You can't change your own permissions.");
    await assertUserReach(row.relation_name, actor);
  } else {
    await assertRoleReach(row.relation_name, actor);
  }

  // Adding a grant or lifting a deny gives; the opposite only takes away.
  const gives = isTrue(row.deny) ? op === 'remove' : op === 'add';
  if (gives && !PermissionManager.covers(actor, row.document, row.action, row.scope)) {
    refuse(`You can't grant ${row.document}: ${row.action}${row.scope && row.scope !== 'all' ? ` (${row.scope})` : ''}: you don't have it yourself.`);
  }
}

const isAdminRole = (role) => String(role ?? '').trim().toLowerCase() === ADMIN.toLowerCase();

async function checkUserRole(row) {
  const actor = grantActor();
  if (!actor || !row) return;
  // The superuser's power is the account itself, not grants: a role by that
  // name holds none, so the ceiling below would let anyone give it.
  if (isAdminRole(row.role)) refuse('Only the Administrator account has administrator rights; it is not a role that can be assigned.');
  if (row.user === actor) refuse("You can't change your own roles.");
  await assertUserReach(row.user, actor);
  await assertRoleReach(row.role, actor, `You can't assign the role ${row.role}: it gives permissions beyond yours.`);
}

async function roleOfId(db, id) {
  return id == null ? null : (await db.qx()('Role').where({ id }).first('name'))?.name ?? null;
}

async function checkRoleInclude(db, row) {
  const actor = grantActor();
  if (!actor || !row) return;
  if (isAdminRole(row.role)) refuse('"Administrator" is not a role that can be included.');
  await assertRoleReach(row.role, actor, `You can't include the role ${row.role}: it gives permissions beyond yours.`);
  await assertRoleReach(await roleOfId(db, row.parent_id), actor);
}

/** The stored row a delete/update event points to (deleteRow passes only its name). */
async function stored(db, document, doc) {
  if (doc && doc.id != null && Object.keys(doc).length > 2) return doc;
  if (doc?.name == null) return null;
  return await db.qx()(document).where({ name: doc.name }).first();
}

let wired = false;

export function setupGrantGuard(KnexORM) {
  if (wired) return;
  wired = true;

  KnexORM.on('beforeCreate:Permission', ({ doc }) => checkPermission(doc, 'add'));
  KnexORM.on('beforeDelete:Permission', async ({ db, doc }) => {
    if (!grantActor()) return;
    await checkPermission(await stored(db, 'Permission', doc), 'remove');
  });
  KnexORM.on('beforeUpdate:Permission', async ({ db, name, doc, before }) => {
    if (!grantActor()) return;
    const prev = before ?? await stored(db, 'Permission', { name });
    await checkPermission(prev, 'remove');
    await checkPermission({ ...prev, ...doc }, 'add');
  });

  KnexORM.on('beforeCreate:User Role', ({ doc }) => checkUserRole(doc));
  KnexORM.on('beforeDelete:User Role', async ({ db, doc }) => {
    if (!grantActor()) return;
    await checkUserRole(await stored(db, 'User Role', doc));
  });
  KnexORM.on('beforeUpdate:User Role', async ({ db, name, doc, before }) => {
    if (!grantActor()) return;
    const prev = before ?? await stored(db, 'User Role', { name });
    await checkUserRole(prev);
    await checkUserRole({ ...prev, ...doc });
  });

  KnexORM.on('beforeCreate:Role Include', ({ db, doc }) => checkRoleInclude(db, doc));
  KnexORM.on('beforeUpdate:Role Include', async ({ db, name, doc, before }) => {
    if (!grantActor()) return;
    const prev = before ?? await stored(db, 'Role Include', { name });
    await checkRoleInclude(db, { ...prev, ...doc });
  });
}
