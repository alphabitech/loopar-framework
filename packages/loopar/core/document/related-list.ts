'use strict';

/**
 * Related lists: a section of a record's form that shows the records of
 * another entity pointing at it (a client's sites, a site's stations), and
 * lets them be added and edited from there. They stay records of their own
 * (own list, permissions, links, history): the form is just where they are
 * managed together with their parent.
 *
 * The element (`related_list`) says which entity, through which connection
 * field (empty: the first connection of that entity to the parent's), which
 * columns, how many rows and an optional filter. The data is read from the
 * parent entity's structure as stored (never what the client sends), with
 * the user's list permission on the related entity.
 */
import { loopar } from '../loopar.ts';
import { __ } from '../global/i18n.ts';
import { scopedQuery } from './dashboard.ts';
import { PermissionManager } from '../auth/PermissionManager.ts';

export const RELATED_LIST = 'related_list';
const MAX_ROWS = 100;

function findNode(nodes, key) {
  for (const node of nodes || []) {
    if (node?.node === key) return node;
    const found = findNode(node?.elements, key);
    if (found) return found;
  }
  return null;
}

/** Connection fields of `entity`'s structure: [{ name, options }]. */
function connectionsOf(structure, out = []) {
  for (const el of structure || []) {
    if (el?.element === 'connection' && el.data?.name) out.push({ name: el.data.name, options: el.data.options });
    connectionsOf(el?.elements, out);
  }
  return out;
}

/**
 * The connection of `related` that points at `parent`: the one named when it
 * does, else the first one to that entity. null when there is none.
 */
export async function relatedLinkField(related, parent, named = null) {
  const doc = await loopar.newDocument(related);
  const structure = loopar.utils.JSONparse(doc.__ENTITY__?.doc_structure, []);
  const links = connectionsOf(structure).filter((c) => !c.options || loopar.utils.compare(c.options, parent));
  if (named) return links.find((c) => c.name === named)?.name || null;
  return links.find((c) => loopar.utils.compare(c.options, parent))?.name || null;
}

/**
 * Rows of the related list `nodeKey` of the record `parentName` of
 * `parentEntity`, as `user` sees them:
 *   { entity, link_field, fields, headers, rows, titles, labels, total, can_create }
 *   | { denied: true } | { issue }
 */
export async function relatedListData(parentEntity, parentName, nodeKey, user = loopar.auth.user()) {
  const parent = await loopar.newDocument(parentEntity);
  const structure = loopar.utils.JSONparse(parent.__ENTITY__?.doc_structure, []);
  const node = findNode(structure, nodeKey);
  if (!node || node.element !== RELATED_LIST) return { issue: 'Element not found' };
  if (!parentName) return { issue: 'Save the record first' };

  const data = node.data || {};
  const entity = String(data.entity || '').trim();
  if (!entity || !loopar.getRef(entity)) return { issue: `Entity "${entity}" not found` };
  const linkField = await relatedLinkField(entity, parent.__ENTITY__.name, String(data.link_field || '').trim() || null);
  if (!linkField) return { issue: `${entity} has no connection to ${parent.__ENTITY__.name}` };

  const q = scopedQuery(entity, data.filter, user);
  if (!q) return { denied: true };

  const known = new Set(q.ref.__FIELDS__ || []);
  const fields = String(data.fields || '').split(',').map((f) => f.trim())
    .filter((f) => f && f !== 'name' && f !== linkField && known.has(f));
  const limit = Math.min(Math.max(parseInt(data.limit, 10) || 20, 1), MAX_ROWS);

  const base = q.qb.where(linkField, parentName);
  const [{ total } = { total: 0 }] = await base.clone().count({ total: 'id' });
  const rows = await base.select(['name', ...fields]).orderBy('id', 'asc').limit(limit);

  // Titles instead of codes, as in lists: the row's and its links'.
  const doc = await loopar.newDocument(q.ref.__NAME__);
  const titles = await doc.titlesFor(rows.map((row) => row.name)) || {};
  const linked = await doc.linkTitles(rows);
  const links = doc.linkedFields();
  const labels = {};
  for (const field of fields) {
    if (links[field] && linked[links[field]]) labels[field] = linked[links[field]];
  }
  const can = (action) => !!PermissionManager.scope(q.ref.__NAME__, action, user);

  return {
    entity: q.ref.__NAME__,
    link_field: linkField,
    fields,
    headers: Object.fromEntries(fields.map((f) => [f, __(q.ref.__FIELD_META__?.[f]?.label || loopar.utils.Capitalize(f.replaceAll('_', ' ')))])),
    rows,
    titles,
    labels,
    total: Number(total || 0),
    can_create: can('create'),
    can_update: can('update'),
  };
}
