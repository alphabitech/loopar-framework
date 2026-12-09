'use strict';

import fs from 'node:fs';
import path from 'node:path';

/**
 * Up to 7.9.44 the core installer shipped two letterheads of the site
 * templates' demo ("Clearwell Cleaning", "Oakline Floors"): Letterhead had
 * include_in_installer on, so building loopar's installer copied the
 * developer tenant's rows. Every tenant that installed or updated loopar got
 * them, and "Clearwell Cleaning" came as the default letterhead, taking the
 * default away from the tenant's own one: its prints showed the demo's
 * tagline and footer.
 *
 * They go only when they are still the shipped demo (same name and tagline),
 * no installed app ships them on purpose (a cleaning site template carries
 * "Clearwell Cleaning" as its identity) and no print format names them. If
 * the default went with them and a single letterhead is left, that one is
 * the default again; with several, the choice is left to the tenant.
 */
export const description = 'Remove the demo letterheads the core installer shipped; give the default back';

const DEMO = {
  'Clearwell Cleaning': 'Residential & Commercial Cleaning — Riverton',
  'Oakline Floors': 'Hardwood Installation & Refinishing — Riverton',
};

/** Letterheads an installed app (other than loopar) ships in its installer.json. */
async function shippedByApps(knex, root) {
  const shipped = new Set();
  if (!(await knex.schema.hasTable('App'))) return shipped;
  for (const { name } of await knex('App').select('name')) {
    if (!name || name === 'loopar') continue;
    try {
      const file = path.join(root, 'apps', name, 'installer.json');
      const docs = JSON.parse(fs.readFileSync(file, 'utf8')).documents || {};
      for (const key of Object.keys(docs)) {
        if (key.startsWith('Letterhead:')) shipped.add(key.slice('Letterhead:'.length));
      }
    } catch {
      // No installer on disk for that app: it ships nothing here.
    }
  }
  return shipped;
}

/** Letterheads a print format points to. */
async function namedByPrintFormats(knex) {
  const table = 'Print Format Builder';
  if (!(await knex.schema.hasTable(table)) || !(await knex.schema.hasColumn(table, 'letterhead'))) return new Set();
  const rows = await knex(table).whereNotNull('letterhead').select('letterhead');
  return new Set(rows.map((r) => r.letterhead));
}

export async function up({ loopar, knex, log }) {
  if (!(await knex.schema.hasTable('Letterhead'))) return;

  const keep = await shippedByApps(knex, loopar.pathRoot);
  const named = await namedByPrintFormats(knex);
  const softDelete = await knex.schema.hasColumn('Letterhead', '__deleted_at__');
  const rows = (await knex('Letterhead').select('*')).filter((r) => !softDelete || r.__deleted_at__ == null);

  const demo = rows.filter((r) => Object.hasOwn(DEMO, r.name) && r.tagline === DEMO[r.name]
    && !keep.has(r.name) && !named.has(r.name));
  if (!demo.length) {
    log('no demo letterheads to remove');
    return;
  }

  await knex('Letterhead').whereIn('id', demo.map((r) => r.id)).delete();

  const left = rows.filter((r) => !demo.includes(r));
  let defaultNote = '';
  if (demo.some((r) => Number(r.is_default) === 1) && left.length && !left.some((r) => Number(r.is_default) === 1)) {
    if (left.length === 1) {
      await knex('Letterhead').where({ id: left[0].id }).update({ is_default: 1 });
      defaultNote = `; "${left[0].name}" is the default again`;
    } else {
      defaultNote = `; ${left.length} letterheads left, none default: choose one in Letterhead`;
    }
  }

  log(`demo letterheads removed: ${demo.map((r) => r.name).join(', ')}${defaultNote}`);
}
