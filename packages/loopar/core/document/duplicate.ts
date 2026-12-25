'use strict';

/*
 * "Duplicate" of a record: the new form (`{Entity}/create?duplicate=<record>`)
 * opens with the record's values and child rows; nothing is stored until the
 * user saves it, as a new record.
 *
 * By default it takes what the user could have typed in that form. Left at
 * their defaults: the name, passwords, private files (they belong to their
 * record), the workflow state, unique fields, and the hidden and read-only
 * ones, which hold what the system wrote for that record (tokens, statuses,
 * links to what came out of it). A field says otherwise with `on_duplicate`:
 * "copy" or "skip". The write policy always wins: a field the user may not
 * write on a new record is never copied.
 */

import { loopar } from '../loopar.ts';
import { fileManage } from '../file-manage.ts';
import { workflowFor } from './workflow.ts';
import { policyMapOf, currentActor } from '../auth/field-access.ts';
import { canWriteFromInput, WRITE_POLICY } from '../global/field-policy.ts';
import { isComputedField } from '../global/formula.ts';
import type CoreDocument from './core-document.ts';

/** Field setting `on_duplicate`. */
export const ON_DUPLICATE = Object.freeze({ COPY: 'copy', SKIP: 'skip' });

const IDENTITY = new Set(['id', 'name', 'parent_id', 'parent_document']);
const on = (v) => loopar.utils.trueValue(v);

/** Does a duplicate take the value of `node`? `rule`: its write policy, if any. */
function isCopied(node, rule, actor) {
  const data = node?.data || {};
  if (!data.name || IDENTITY.has(data.name)) return false;
  if ([PASSWORD, REVIEW].includes(node.element)) return false;
  if ([FILE_INPUT, IMAGE_INPUT].includes(node.element) && on(data.private)) return false;
  if (rule && !canWriteFromInput({ ...rule, name: data.name }, { op: 'create', actor }).allowed) return false;

  if (data.on_duplicate === ON_DUPLICATE.COPY) return true;
  if (data.on_duplicate === ON_DUPLICATE.SKIP) return false;

  if (isComputedField(data)) return true;
  if (on(data.unique) || on(data.readonly) || rule?.policy === WRITE_POLICY.DISPLAY_ONLY) return false;
  // A hidden table is content the view draws its own way (an estimate's lines).
  return !on(data.hidden) || node.element === FORM_TABLE;
}

/** The nodes of `structure` a duplicate copies. */
async function copiedNodes(entity, structure) {
  const policies = policyMapOf(entity);
  const actor = await currentActor(policies);
  return loopar.utils.fieldList(structure).filter((node) => isCopied(node, policies[node?.data?.name], actor));
}

/** Rows of a child table as new rows: what isn't copied starts at its default. */
async function duplicateRows(childEntity, rows) {
  const ref = loopar.getRef(childEntity);
  if (!ref || !Array.isArray(rows)) return [];
  const structure = fileManage.getStructure(ref);
  const copied = new Set((await copiedNodes(ref.__NAME__, structure)).map((node) => node.data.name));
  const columns = loopar.utils.fieldList(structure)
    .filter((node) => node?.data?.name && !IDENTITY.has(node.data.name) && fieldIsWritable(node))
    .map((node) => node.data);

  return rows.map((row) => {
    // Identified as a row added in the form (form-table.tsx): the save stores it as new.
    const key = loopar.utils.randomString(15);
    const out: Record<string, any> = { id: key, name: key };
    for (const { name, default_value } of columns) {
      // Every field is there, empty or not: the form's table needs the key.
      out[name] = (copied.has(name) ? row[name] : default_value) ?? '';
    }
    return out;
  });
}

/** The values a duplicate of `doc` starts with: `{ field: value }`, child rows included. */
export async function duplicateValues(doc: CoreDocument): Promise<Record<string, any>> {
  const entity = doc.__ENTITY__.name;
  const state = (await workflowFor(entity))?.field;
  const values = await doc.rawValues();
  const out: Record<string, any> = {};

  for (const node of await copiedNodes(entity, loopar.utils.JSONparse(doc.__ENTITY__.doc_structure, []))) {
    const { name, options } = node.data;
    if (name === state || !(name in values)) continue;
    out[name] = node.element === FORM_TABLE
      ? await duplicateRows(String(options || '').split(/\r?\n/)[0].trim(), values[name])
      : values[name];
  }
  return out;
}
