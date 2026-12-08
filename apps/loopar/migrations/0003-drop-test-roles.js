'use strict';

/**
 * Up to 7.9.45 the core installer shipped fourteen roles made by the
 * framework's integration tests ("GC Letters", "Inc Base", "Link Portal"…):
 * the tests saved them in a throwaway tenant with app "loopar", the save bumped
 * loopar and rewrote apps/loopar/installer.json from that tenant's database.
 * Every tenant that installed or updated loopar since got them.
 *
 * A role goes only while it is still what the installer left: nobody holds it,
 * it has no grants and no role outside this list includes it. A tenant that
 * happened to give one of these names to a real role keeps it.
 */
export const description = 'Remove the test roles the core installer shipped';

const TEST_ROLES = [
  'GC Letters', 'GC Companies',
  'Inc Base', 'Inc Middle', 'Inc Top',
  'Late Base', 'Late Top',
  'Drop Base', 'Drop Top',
  'Cycle A', 'Cycle B',
  'Auth Readers', 'Link Readers', 'Link Portal',
];

export async function up({ knex, log }) {
  const has = (table) => knex.schema.hasTable(table);
  if (!(await has('Role'))) return;

  const rows = async (table, cols) => (await has(table)) ? await knex(table).select(cols) : [];
  const roles = (await rows('Role', ['id', 'name'])).filter((r) => TEST_ROLES.includes(r.name));
  if (!roles.length) {
    log('no test roles to remove');
    return;
  }

  const assignments = await rows('User Role', ['id', 'role']);
  const includes = await rows('Role Include', ['id', 'role', 'parent_id']);
  const grants = (await rows('Permission', ['id', 'relation', 'relation_name'])).filter((p) => p.relation === 'Role');

  const testIds = new Set(roles.map((r) => r.id));
  const includedFromOutside = (name) => includes.some((i) => i.role === name && !testIds.has(i.parent_id));
  const drop = roles.filter((r) => !assignments.some((a) => a.role === r.name)
    && !grants.some((g) => g.relation_name === r.name)
    && !includedFromOutside(r.name));
  if (!drop.length) {
    log(`test roles kept (in use): ${roles.map((r) => r.name).join(', ')}`);
    return;
  }

  const names = new Set(drop.map((r) => r.name));
  const ids = new Set(drop.map((r) => r.id));
  const includeIds = includes.filter((i) => names.has(i.role) || ids.has(i.parent_id)).map((i) => i.id);

  if (includeIds.length) await knex('Role Include').whereIn('id', includeIds).delete();
  await knex('Role').whereIn('id', [...ids]).delete();

  const kept = roles.filter((r) => !ids.has(r.id)).map((r) => r.name);
  log(`test roles removed: ${drop.map((r) => r.name).join(', ')} (${includeIds.length} include row(s))`
    + (kept.length ? `; kept (in use): ${kept.join(', ')}` : ''));
}
