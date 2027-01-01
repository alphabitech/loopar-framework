'use strict';

/**
 * Renames a record: its `name` (the ID other records link to) and every
 * connection that points to it, in one transaction.
 *
 *   - the row itself keeps its `id`; only `name` changes.
 *   - every connection field targeting the entity (simple, multiple, in
 *     child tables and in single entities) is repointed, soft-deleted rows
 *     included.
 *   - its history and comments (document = entity, document_name = name)
 *     follow it, and the rename itself is logged as an update of `name`.
 *   - `extra({ repoint, bump, from, to })` repoints what is not a connection (e.g. a
 *     Permission's relation_name), inside the same transaction.
 *
 * Database foreign keys are RESTRICT on update too: while the references
 * move, PostgreSQL drops and recreates the keys that point to the entity
 * (DDL is transactional there) and MySQL turns the checks off for the
 * transaction's connection. SQLite has none.
 *
 * Names are immutable through the normal save path; this is the one way to
 * change one, and each caller decides when that is allowed.
 */

import { loopar } from '../loopar.ts';
import { linkIndex } from './referential-integrity.ts';
import { existingForeignKeys, dropForeignKey, createForeignKey, supportsForeignKeys } from './foreign-keys.ts';
import { multipleValues } from '../global/element-definition.ts';
import { recordHistory, ACTIONS } from './document-history.ts';

const key = (name) => loopar.utils.toEntityKey(name);
const lower = (s) => String(s ?? '').toLowerCase();

// "!" escapes LIKE wildcards (same meaning on every dialect).
const likeJsonItem = (name) => `%${JSON.stringify(String(name)).replace(/[!%_]/g, (c) => `!${c}`)}%`;

async function hasTable(db, table) {
  try { return await db.qx().schema.hasTable(table); } catch { return false; }
}

/** Repoints `column` from → to in `table` (optionally narrowed by `where`). */
async function repoint(db, table, column, from, to, { multiple = false, where = {} } = {}) {
  if (!multiple) {
    return await db.qx()(table).where({ ...where, [column]: from }).update({ [column]: to });
  }
  // A multiple connection stores a JSON array of names.
  const rows = await db.qx()(table).where(where)
    .whereRaw(`?? LIKE ? ESCAPE '!'`, [column, likeJsonItem(from)])
    .select('id', column);
  let changed = 0;
  for (const row of rows) {
    const values = multipleValues(row[column]);
    if (!values.includes(String(from))) continue;
    const next = [...new Set(values.map((v) => (v === String(from) ? String(to) : v)))];
    await db.qx()(table).where({ id: row.id }).update({ [column]: JSON.stringify(next) });
    changed++;
  }
  return changed;
}

/** The same for a field of a single entity. */
async function repointSingle(db, { entity, field, multiple }, from, to) {
  const value = (await db.singleValues(entity))?.[field];
  const names = multiple ? multipleValues(value) : [String(value ?? '')];
  if (!names.includes(from)) return 0;
  const next = [...new Set(names.map((v) => (v === from ? to : v)))];
  await db.writeSingle(entity, { [field]: multiple ? JSON.stringify(next) : to }, { quiet: true });
  return 1;
}

/** Runs `fn` with the database keys that point to `entity`.name out of the way. */
async function withKeysRelaxed(db, entity, fn) {
  if (!supportsForeignKeys(db)) return await fn();
  const keys = (await existingForeignKeys(db))
    .filter((fk) => lower(fk.refTable) === lower(entity) && lower(fk.refColumn) === 'name');
  if (!keys.length) return await fn();

  if (db.isMySQLLike) {
    await db.qx().raw('SET FOREIGN_KEY_CHECKS = 0');
    try { return await fn(); }
    finally { await db.qx().raw('SET FOREIGN_KEY_CHECKS = 1'); }
  }

  for (const fk of keys) await dropForeignKey(db, fk);
  const result = await fn();
  // Recreated in the same transaction: they validate every row again.
  for (const fk of keys) await createForeignKey(db, fk);
  return result;
}

/**
 * → { references: { "<table>.<column>": count } }
 * Throws when `from` doesn't exist or `to` is taken.
 */
export async function renameRecord(entity, from, to, { extra = null } = {}) {
  const db = loopar.db;
  from = String(from ?? '');
  to = String(to ?? '').trim();
  if (!to) loopar.throw('The new name is required.');
  if (from === to) return { references: {} };

  const ref = loopar.getRef(entity);
  if (!ref) loopar.throw(`Entity ${entity} not found.`);
  if (ref.is_single || ref.is_virtual) loopar.throw(`${entity} records have no name to change.`);

  const report = { references: {} };
  const bump = (k, n) => { if (n) report.references[k] = (report.references[k] || 0) + n; };

  await db.withTransaction(async () => {
    const row = await db.qx()(entity).where({ name: from }).first('id');
    if (!row) loopar.throw(`${entity} ${from} not found.`);
    if (await db.qx()(entity).where({ name: to }).first('id')) {
      loopar.throw(`${entity} <strong>${to}</strong> already exists.`);
    }

    await withKeysRelaxed(db, entity, async () => {
      await db.qx()(entity).where({ id: row.id }).update({ name: to });

      for (const src of linkIndex().incoming.get(key(entity)) || []) {
        if (src.single) {
          bump(`${src.entity}.${src.field}`, await repointSingle(db, src, from, to));
          continue;
        }
        bump(`${src.entity}.${src.field}`, await repoint(db, src.entity, src.field, from, to, { multiple: src.multiple }));
      }

      for (const table of ['Document History', 'Comment']) {
        if (!(await hasTable(db, table))) continue;
        bump(`${table}.document_name`, await repoint(db, table, 'document_name', from, to, { where: { document: ref.__NAME__ } }));
      }

      if (extra) await extra({ repoint: (table, column, where = {}) => repoint(db, table, column, from, to, { where }), bump, from, to });
    });

    await recordHistory(ref.__NAME__, to, ACTIONS.UPDATED, {
      diff: { name: { before: from, after: to } },
    });
  });

  return report;
}
