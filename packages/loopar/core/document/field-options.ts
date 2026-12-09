'use strict';

/**
 * Options of a select taken from a record: the field says which connection
 * of its form holds the record (`options_from`), which child table of that
 * record (`options_table`) and which column of its rows (`options_column`) —
 * a station's stage among the stages of its process. Read from the form
 * entity's structure as stored and with the user's `view` grant on the
 * record's entity (never what the client sends).
 */
import { loopar } from '../loopar.ts';
import { PermissionManager } from '../auth/PermissionManager.ts';

function findField(nodes, name) {
  for (const node of nodes || []) {
    if (node?.data?.name === name) return node;
    const found = findField(node?.elements, name);
    if (found) return found;
  }
  return null;
}

const rowsOf = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
  }
  return [];
};

/**
 * `{ options: [{ value, label }] }` for the select `field` of `entity` when
 * the record chosen in its `options_from` field is `value`; `{ options: [] }`
 * when there is no such record or the user can't see it; `{ issue }` when the
 * field isn't set up for it.
 */
export async function fieldOptions(entity, field, value, user = loopar.auth.user()) {
  const doc = await loopar.newDocument(entity);
  const structure = loopar.utils.JSONparse(doc.__ENTITY__?.doc_structure, []);
  const node = findField(structure, field);
  const data = node?.data || {};
  if (!node || node.element !== 'select' || !data.options_from || !data.options_table || !data.options_column) {
    return { issue: `${field} takes no options from a record` };
  }
  const source = findField(structure, data.options_from);
  const target = source?.element === 'connection' ? String(source.data?.options || '').trim() : '';
  if (!target || !loopar.getRef(target)) return { issue: `${data.options_from} is not a connection` };
  if (!value || !PermissionManager.scope(target, 'view', user)) return { options: [] };

  const record = await loopar.getDocument(target, String(value), null, { ifNotFound: null });
  if (!record) return { options: [] };
  const seen = new Set();
  const options = [];
  for (const row of rowsOf(await record[data.options_table])) {
    const v = row?.[data.options_column];
    if (v === undefined || v === null || v === '' || seen.has(String(v))) continue;
    seen.add(String(v));
    options.push({ value: String(v), label: String(v) });
  }
  return { options };
}
