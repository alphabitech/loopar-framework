'use strict';

/**
 * Older installs seeded three system roles that no installer creates anymore
 * and that no code reads: "Administrator" ("Full access to everything"),
 * "Guest" and "User". None has grants: the superuser's power belongs to the
 * Administrator account itself, and Guest/User are not roles but the
 * anonymous and signed-in states.
 *
 * "Administrator" read as full access while giving nothing, and since it held
 * no grants the grant ceiling let any user manager hand it out; its
 * assignments go with it and the name is now reserved (Role.beforeSave,
 * grant guard). "Guest" and "User" go only while they are still empty — no
 * grants and nobody holding them — so a tenant that turned them into real
 * roles keeps them.
 */
export const description = 'Drop the legacy Administrator, Guest and User roles';

const key = (v) => String(v ?? '').trim().toLowerCase();

export async function up({ knex, log }) {
  const has = (table) => knex.schema.hasTable(table);
  if (!(await has('Role'))) return;

  // Names matched in JS: MySQL compares case-insensitively, SQLite doesn't.
  const rows = async (table, cols) => (await has(table)) ? await knex(table).select(cols) : [];
  const assignments = await rows('User Role', ['id', 'role']);
  const includes = await rows('Role Include', ['id', 'role']);
  const grants = (await rows('Permission', ['id', 'relation', 'relation_name'])).filter((p) => p.relation === 'Role');

  const used = (name) => assignments.some((r) => key(r.role) === name) || includes.some((r) => key(r.role) === name)
    || grants.some((p) => key(p.relation_name) === name);

  const drop = new Set(['administrator']);
  for (const name of ['guest', 'user']) if (!used(name)) drop.add(name);

  const ids = (list, field) => list.filter((r) => drop.has(key(r[field]))).map((r) => r.id);
  const del = async (table, list) => (list.length ? await knex(table).whereIn('id', list).delete() : 0);

  const a = await del('User Role', ids(assignments, 'role'));
  const i = await del('Role Include', ids(includes, 'role'));
  const g = await del('Permission', ids(grants, 'relation_name'));
  const roles = (await knex('Role').select('id', 'name')).filter((r) => drop.has(key(r.name)));
  const removed = await del('Role', roles.map((r) => r.id));

  log(`legacy roles removed: ${roles.map((r) => r.name).join(', ') || 'none'} (${removed}); `
    + `${a} assignment(s), ${i} include(s), ${g} grant(s)`);
}
