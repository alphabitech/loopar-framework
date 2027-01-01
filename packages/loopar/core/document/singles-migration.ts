import fs from 'node:fs';
import path from 'node:path';
import { addAuditColumns, addPrimaryKey } from '../global/audit.ts';
import { encodeValues, jsonObject } from '../global/json-values.ts';

const OLD = 'Document Single Values';
const SINGLE = 'Single';

/**
 * Singles kept a row per field in `Document Single Values`, every value as
 * text. Each is now one row of `Single`, its values together and with their
 * type (global/json-values.ts). At boot, before anything reads a setting: a
 * tenant updated from before, or a backup of then just restored. Nothing to
 * do once the old table is gone.
 *
 * The old rows are written to a file next to the tenant's backups first (the
 * secrets in them stay encrypted), and their table goes only when every one
 * of its singles is in `Single`. It can stop halfway and start again: a value
 * already in `Single` is the good one.
 */
export async function migrateSingles(loopar: Record<string, any>) {
  const db = loopar.db;
  if (!(await db.hasTable(OLD))) return;

  const rows = await db.qx()(OLD).select('document', 'field', 'value').orderBy('id');
  if (rows.length) await keepCopy(loopar, rows);

  // Made here and not by the update of the framework's app: reading a setting needs it.
  // (A table of its own statement: MySQL commits whatever is open when it makes one.)
  if (!(await db.hasTable(SINGLE))) {
    await db.qx().schema.createTable(SINGLE, (t) => {
      addPrimaryKey(t);
      t.string('name', 255).notNullable().unique();
      t.jsonb('data');
      addAuditColumns(t, db.knex);
    });
  }

  const singles = new Map<string, { meta: any; values: Record<string, unknown> }>();
  for (const { document, field, value } of rows) {
    if (!document || !field || field === 'name' || field === 'id' || field.startsWith('__')) continue;
    const ref = loopar.getRef(document);
    const name = ref?.__NAME__ || document;
    if (!singles.has(name)) singles.set(name, { meta: ref?.__FIELD_META__, values: {} });
    singles.get(name).values[field] = value;
  }

  await db.withTransaction(async () => {
    for (const [name, { meta, values }] of singles) {
      const data = encodeValues(values, meta);
      await db.qx()(SINGLE).insert({ name, data: JSON.stringify(data) }).onConflict('name').ignore();
      const stored = jsonObject((await db.qx()(SINGLE).where({ name }).first('data'))?.data);
      if (Object.keys(data).some((field) => !(field in stored))) {
        await db.qx()(SINGLE).where({ name }).update({ data: JSON.stringify({ ...data, ...stored }) });
      }
    }
  });

  await db.qx().schema.dropTableIfExists(OLD);
  await renameRecords(db);
  console.log(`[singles] ${loopar.tenantId}: ${singles.size} single(s) moved to Single`);
}

/** The old rows as they were, in backups/<tenant>/. */
async function keepCopy(loopar: Record<string, any>, rows: unknown[]) {
  const { backupsDir } = await import('../backup/engine.ts');
  const dir = backupsDir(loopar.pathRoot, loopar.tenantId);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `document-single-values-${stamp}.json`), JSON.stringify(rows, null, 2), { mode: 0o600 });
}

/** The old entity's record, its permissions and history, under the new name. */
async function renameRecords(db: any) {
  if (!(await db.hasTable('Entity'))) return;
  // The app update may have brought the new one already.
  if (await db.qx()('Entity').where({ name: SINGLE }).first('id')) await db.qx()('Entity').where({ name: OLD }).delete();
  const { applyRenameToDatabase } = await import('./entity-rename.ts');
  await applyRenameToDatabase({ type: 'Entity', from: OLD, to: SINGLE });
}
