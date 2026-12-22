'use strict';

/**
 * Desk Pages are called dashboards, and a Dashboard is designed like them
 * (8.1.0). Two things of a tenant follow here:
 *
 *   - Dashboard: its items (the Dashboard Item rows: charts and numbers with
 *     a width) become its design, and its app becomes a module of that app;
 *   - Desk Page Builder → Dashboard Builder: the rows of the apps not updated
 *     yet, the grants and the history that name the old builder. The files,
 *     and each app's own rows, come with the update of that app.
 */
export const description = 'Dashboards: items to design, Desk Page Builder to Dashboard Builder';

const OLD = 'Desk Page Builder', NEW = 'Dashboard Builder';

/** Items → rows of columns, as wide as they were (of 12, wrapping past it). */
export function designOf(id, items) {
  const rows = [];
  let used = 0;
  for (const item of items) {
    const width = [3, 4, 6, 8, 12].includes(Number(item.width)) ? Number(item.width) : 6;
    if (!rows.length || used + width > 12) { rows.push([]); used = 0; }
    rows.at(-1).push({ item, width });
    used += width;
  }

  return rows.map((cells, r) => {
    const free = 12 - cells.reduce((sum, c) => sum + c.width, 0);
    const widths = [...cells.map((c) => c.width), ...(free ? [free] : [])];
    return {
      node: `db${id}_r${r}`,
      element: 'row',
      data: { layout: JSON.stringify(widths.map((w) => Math.round((w / 12) * 10000) / 100)) },
      elements: widths.map((_, c) => ({
        node: `db${id}_r${r}_c${c}`,
        element: 'col',
        data: {},
        elements: cells[c] ? [elementOf(`db${id}_r${r}_c${c}_e`, cells[c].item)] : [],
      })),
    };
  });
}

function elementOf(node, item) {
  const filled = (data) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null && v !== undefined && v !== ''));
  return item.item_type === 'number'
    ? {
      node, element: 'number_card',
      data: filled({ label: item.label || item.entity, entity: item.entity, aggregate: item.aggregate, field: item.value_field, filter: item.filter, format: item.format, prefix: item.prefix }),
    }
    : { node, element: 'chart', data: filled({ label: item.label, chart: item.chart }) };
}

export async function up({ knex, db, log, migrate }) {
  const has = (table) => knex.schema.hasTable(table);

  if (await has('Dashboard') && await migrate.hasColumn('Dashboard', 'doc_structure')) {
    const hasApp = await migrate.hasColumn('Dashboard', 'app');
    const items = await has('Dashboard Item')
      ? await knex('Dashboard Item').where({ parent_document: 'Dashboard' }).orderBy('id') : [];
    const modules = await knex('Module').select('id', 'name', 'app_name', 'in_sidebar').orderBy('id');
    const moduleOf = (app) => {
      const own = modules.filter((m) => m.app_name === app);
      return (own.find((m) => Number(m.in_sidebar)) || own[0])?.name;
    };

    let designed = 0;
    for (const dashboard of await knex('Dashboard').select('*')) {
      const change: Record<string, any> = {};
      if (!dashboard.module) change.module = (hasApp && moduleOf(dashboard.app)) || 'core';
      if (!dashboard.doc_structure || dashboard.doc_structure === '[]') {
        change.doc_structure = JSON.stringify(designOf(dashboard.id, items.filter((i) => String(i.parent_id) === String(dashboard.id))));
      }
      if (Object.keys(change).length) designed += await knex('Dashboard').where({ id: dashboard.id }).update(change);
    }
    log(`${designed} dashboard(s) designed from their items`);

    if (await has('Dashboard Item')) await knex.schema.dropTable('Dashboard Item');
    for (const column of ['app', 'items']) {
      if (!(await migrate.hasColumn('Dashboard', column))) continue;
      await db.dropFrameworkForeignKeys?.('Dashboard');
      await db.dropOrphanColumn('Dashboard', column);
    }
  }

  if (await has(OLD)) {
    if (await has(NEW)) {
      const known = new Set((await knex(NEW).select('name')).map((r) => r.name));
      const columns = new Set((await db.getTableDescription(NEW)).map((c) => String(c.name)));
      // Ids are given: the sequence of the new table doesn't know the ones the install wrote (Postgres).
      let { id } = await knex(NEW).max({ id: 'id' }).first();
      for (const { id: _id, ...row } of await knex(OLD).select('*')) {
        if (known.has(row.name)) continue;
        await knex(NEW).insert({ ...Object.fromEntries(Object.entries(row).filter(([c]) => columns.has(c))), id: ++id });
      }
    }
    await knex.schema.dropTable(OLD);
  }

  await knex('Builder').where({ name: OLD }).delete();

  // Grants embed the document in their name: "Role-<role>-<document>-<action>".
  if (await has('Permission')) {
    for (const grant of await knex('Permission').select('id', 'name').where({ document: OLD })) {
      const name = String(grant.name || '').replace(`-${OLD}-`, `-${NEW}-`);
      if (await knex('Permission').where({ name }).whereNot({ id: grant.id }).first('id')) await knex('Permission').where({ id: grant.id }).delete();
      else await knex('Permission').where({ id: grant.id }).update({ document: NEW, name });
    }
    await knex('Permission').where({ document: 'Dashboard Item' }).delete();
  }
  for (const table of ['Document History', 'Comment']) {
    if (await has(table) && await migrate.hasColumn(table, 'document')) await knex(table).where({ document: OLD }).update({ document: NEW });
  }
}
