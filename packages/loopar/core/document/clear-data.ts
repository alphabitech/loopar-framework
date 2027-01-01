'use strict';

/**
 * Clear data: empties a tenant's transactions (and, on request, its master
 * data) while it keeps its configuration, users and installed apps — how a
 * site that was tried out with test records starts production without being
 * reinstalled (a reset would also take away its chart of accounts, settings
 * and catalogs).
 *
 * Every entity declares what its records are with `data_kind` (Entity form):
 *
 *   config       settings, catalogs, templates, charts      never cleared
 *   master       customers, suppliers, items, employees     only with `masters`
 *   transaction  quotes, invoices, payments, projects       always cleared
 *
 * Entities without a kind are never touched, and child tables go with their
 * parent. Master records the configuration points to stay (a plan's service
 * item, the POS walk-in customer), with what they point to and what requires
 * them. Along with the records it removes:
 *
 *   - the rows of their child tables,
 *   - the framework records attached to them by document/document_name
 *     (history, comments, notifications, events, signature requests) and,
 *     in turn, the history and comments of those,
 *   - the links that records which stay hold to them (set to NULL; a
 *     required one stops the whole operation before anything is written),
 *   - the naming-series counters of the cleared entities, so their
 *     numbering starts again.
 *
 * Then every installed app that ships `apps/<app>/clear-data.ts` gets
 * `after({ entities, masters })` to reset what it keeps derived from them
 * (e.g. the stock quantity cached on each item).
 *
 * Writes go straight through the query builder, like restore and the
 * installer: a document's own delete rules (an issued invoice must be
 * cancelled, a payment reverses its entry) are for a single record, not for
 * emptying a tenant. Everything but the apps' `after` runs in one
 * transaction; database foreign keys are relaxed while it runs.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loopar } from '../loopar.ts';
import { linkIndex } from './referential-integrity.ts';
import { existingForeignKeys, dropForeignKey, createForeignKey, supportsForeignKeys } from './foreign-keys.ts';
import { seriesKeyPattern } from './naming-series.ts';
import { findSource } from '../source-files.ts';
import { multipleValues } from '../global/element-definition.ts';

export const DATA_KINDS = ['config', 'master', 'transaction'];

const NAMING_SERIES = 'Naming Series';
// apps/<app>/clear-data.ts or .js
const APP_FILE = 'clear-data';
const CHUNK = 500;

const key = (name) => loopar.utils.toEntityKey(name);
const lower = (s) => String(s ?? '').toLowerCase();
const chunks = (list) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));
const add = (map, k, n) => { if (n) map[k] = (map[k] || 0) + Number(n); };

const isTable = (ref) => !!ref && !ref.is_single && !ref.is_virtual;
const values = (v, multiple) => (multiple ? multipleValues(v) : (v == null || v === '' ? [] : [String(v)]));

/**
 * What a Clear data would touch in the current tenant (nothing is read from
 * the database):
 *   entities  names of the entities emptied
 *   children  [{ entity, parents }] child tables whose rows under those parents go
 *   unlink    [{ entity, field, target, single, multiple, required, skipParents? }]
 *             links of records that stay, to entities that are emptied
 *   attached  entities whose records attach to others by document/document_name
 */
export function clearPlan({ masters = false } = {}) {
  const kinds = masters ? ['transaction', 'master'] : ['transaction'];
  const refs = Object.values(loopar.getRefs());
  const entities = refs.filter((r) => isTable(r) && !r.is_child && kinds.includes(r.data_kind)).map((r) => r.__NAME__);
  const cleared = new Set(entities.map(key));

  const { childParents, incoming } = linkIndex();
  const children = [];
  const childOf = new Map(); // child key → { mine: cleared parents, others: kept parents }
  for (const [childKey, parents] of childParents) {
    const ref = loopar.getRef(childKey);
    if (!isTable(ref)) continue;
    const mine = parents.filter((p) => cleared.has(key(p)));
    childOf.set(childKey, { mine, others: parents.filter((p) => !cleared.has(key(p))) });
    if (mine.length) children.push({ entity: ref.__NAME__, parents: mine });
  }

  const unlink = [];
  for (const target of entities) {
    for (const src of incoming.get(key(target)) || []) {
      const srcKey = key(src.entity);
      if (cleared.has(srcKey)) continue; // emptied too
      const required = !!loopar.getRef(src.entity)?.__FIELD_META__?.[src.field]?.required;
      const link: { entity: string; field: string; target: string; single: boolean; multiple: boolean; required: boolean; skipParents?: unknown[] } = { entity: src.entity, field: src.field, target, single: !!src.single, multiple: !!src.multiple, required };
      if (src.child) {
        const owners = childOf.get(srcKey);
        // Rows under emptied parents go with them; only the others are unlinked.
        if (owners && !owners.others.length) continue;
        if (owners?.mine.length) link.skipParents = owners.mine;
      }
      unlink.push(link);
    }
  }

  const attached = refs
    .filter((r) => isTable(r) && !r.is_child && !cleared.has(key(r.__NAME__))
      && r.__FIELDS__?.includes('document') && r.__FIELDS__.includes('document_name'))
    .map((r) => r.__NAME__);

  return { masters, entities, children, unlink, attached };
}

/** Rows of a kept link (of an entity with a table) that hold a value. */
function linkedRows(db, link) {
  let qb = db.qx()(link.entity).whereNotNull(link.field).whereNot(link.field, '');
  if (link.skipParents) qb = qb.where((w) => w.whereNotIn('parent_document', link.skipParents).orWhereNull('parent_document'));
  // Only some rows: the master records that stay, or their child rows.
  if (link.names) qb = qb.whereIn('name', link.names);
  if (link.parentIds) qb = qb.where({ parent_document: link.parent }).whereIn('parent_id', link.parentIds);
  return qb;
}

/**
 * Links held by the master records that stay (and by their child rows) to
 * entities that are emptied: they are unlinked like any record that stays.
 */
async function keptLinks(db, plan, kept) {
  const cleared = new Set(plan.entities.map(key));
  const { outgoing, childParents } = linkIndex();
  const refOf = (n) => loopar.getRef(n);
  const required = (entity, field) => !!refOf(entity)?.__FIELD_META__?.[field]?.required;
  const links = [];
  for (const [entity, set] of kept) {
    const names = [...set];
    for (const l of outgoing.get(key(entity)) || []) {
      if (!cleared.has(key(l.target))) continue;
      links.push({ entity, field: l.field, target: l.target, multiple: !!l.multiple, required: required(entity, l.field), names });
    }
    const ids = [];
    for (const part of chunks(names)) ids.push(...(await db.qx()(entity).whereIn('name', part).select('id')).map((r) => r.id));
    for (const [childKey, parents] of childParents) {
      if (!ids.length || !parents.some((p) => key(p) === key(entity))) continue;
      const child = refOf(childKey);
      for (const l of outgoing.get(childKey) || []) {
        if (!cleared.has(key(l.target))) continue;
        links.push({ entity: child.__NAME__, field: l.field, target: l.target, multiple: !!l.multiple, required: required(child.__NAME__, l.field), parent: entity, parentIds: ids });
      }
    }
  }
  return links;
}

/** The values a kept link holds (names of the target), from every row. */
async function linkedValues(db, link) {
  if (link.single) return values((await db.singleValues(link.entity))?.[link.field], link.multiple);
  const rows = await linkedRows(db, link).select(link.field);
  return rows.flatMap((r) => values(r[link.field], link.multiple));
}

/**
 * Master records that stay although master data is cleared: the ones kept
 * records point to (configuration, entities without a kind), then — until
 * nothing new turns up — the master records those point to (their own
 * fields and child rows) and the master records that REQUIRE one of them.
 * → Map(entity name → Set(record names)); empty without `masters`.
 */
async function protectedRows(db, plan) {
  const kept = new Map();
  if (!plan.masters) return kept;
  const refOf = (n) => loopar.getRef(n);
  const clearedKeys = new Set(plan.entities.map(key));
  const isMaster = (n) => clearedKeys.has(key(n)) && refOf(n)?.data_kind === 'master';
  const { incoming, outgoing, childParents } = linkIndex();

  const pending = [];
  const keep = (entity, names) => {
    const name = refOf(entity).__NAME__;
    if (!kept.has(name)) kept.set(name, new Set());
    const set = kept.get(name);
    const fresh = names.filter((n) => n && !set.has(n));
    fresh.forEach((n) => set.add(n));
    if (fresh.length) pending.push([name, fresh]);
  };

  // What the records that stay point to.
  for (const link of plan.unlink) {
    if (isMaster(link.target)) keep(link.target, await linkedValues(db, link));
  }

  while (pending.length) {
    const [entity, names] = pending.shift();
    for (const part of chunks(names)) {
      // Its own links to other master records.
      const own = (outgoing.get(key(entity)) || []).filter((l) => isMaster(l.target));
      if (own.length) {
        const rows = await db.qx()(entity).whereIn('name', part).select(own.map((l) => l.field));
        for (const l of own) keep(l.target, rows.flatMap((r) => values(r[l.field], l.multiple)));
      }
      // Its child rows' links.
      const ids = (await db.qx()(entity).whereIn('name', part).select('id')).map((r) => r.id);
      for (const [childKey, parents] of childParents) {
        if (!parents.some((p) => key(p) === key(entity)) || !ids.length) continue;
        const childLinks = (outgoing.get(childKey) || []).filter((l) => isMaster(l.target));
        if (!childLinks.length) continue;
        const rows = await db.qx()(refOf(childKey).__NAME__).where({ parent_document: entity }).whereIn('parent_id', ids)
          .select(childLinks.map((l) => l.field));
        for (const l of childLinks) keep(l.target, rows.flatMap((r) => values(r[l.field], l.multiple)));
      }
      // Master records that can't exist without it (a required link to it).
      for (const src of incoming.get(key(entity)) || []) {
        if (src.child || src.single || src.multiple || !isMaster(src.entity)) continue;
        if (!refOf(src.entity)?.__FIELD_META__?.[src.field]?.required) continue;
        const rows = await db.qx()(src.entity).whereIn(src.field, part).select('name');
        keep(src.entity, rows.map((r) => r.name));
      }
    }
  }
  return kept;
}

/**
 * Throws, listing them, when records that stay hold a REQUIRED link to
 * records that would be deleted: that link can't be cleared, so the data
 * kind of one side must change first. Reads only → { plan, kept } (the
 * plan's `unlink` then includes the links of the master records that stay).
 */
export async function checkClear({ masters = false } = {}) {
  const db = loopar.db;
  const plan = clearPlan({ masters });
  if (!plan.entities.length) {
    loopar.throw('None of the installed apps marks an entity as ' + (masters ? 'master data or transactions' : 'transactions') + ': there is nothing to clear.');
  }
  const kept = await protectedRows(db, plan);
  plan.unlink.push(...await keptLinks(db, plan, kept));
  const blocked = [];
  for (const link of plan.unlink.filter((l) => l.required && !l.single)) {
    const stay = kept.get(loopar.getRef(link.target).__NAME__);
    const gone = (await linkedValues(db, link)).filter((v) => !stay?.has(v));
    if (gone.length) blocked.push(`${link.entity}.${link.field} → ${link.target} (${gone.length} record(s))`);
  }
  if (blocked.length) {
    loopar.throw(`These records stay but require a link to records that would be deleted: ${blocked.join('; ')}. Change the data kind of one side, then try again.`);
  }
  return { plan, kept };
}

/** Runs `fn` with the database keys of `tables` (from or to them) out of the way. */
async function withKeysRelaxed(db, tables, fn) {
  if (!supportsForeignKeys(db)) return await fn();
  if (db.isMySQLLike) {
    await db.qx().raw('SET FOREIGN_KEY_CHECKS = 0');
    try { return await fn(); }
    finally { await db.qx().raw('SET FOREIGN_KEY_CHECKS = 1'); }
  }
  const names = new Set([...tables].map(lower));
  const keys = (await existingForeignKeys(db)).filter((fk) => names.has(lower(fk.table)) || names.has(lower(fk.refTable)));
  for (const fk of keys) await dropForeignKey(db, fk);
  const result = await fn();
  // Recreated in the same transaction (DDL is transactional on PostgreSQL): they validate every row again.
  for (const fk of keys) await createForeignKey(db, fk);
  return result;
}

/**
 * Empties a kept link where it points to deleted records (the whole column,
 * or — when some target records stay — only those values).
 */
async function unlinkField(db, link, stay) {
  const column = link.field;
  // What a value becomes; undefined when everything it points to stays.
  const unlinked = (value) => {
    const before = values(value, link.multiple);
    const after = before.filter((v) => stay?.has(v));
    if (after.length === before.length) return undefined;
    return after.length ? (link.multiple ? JSON.stringify(after) : after[0]) : null;
  };
  if (link.single) {
    const next = unlinked((await db.singleValues(link.entity))?.[column]);
    if (next === undefined) return 0;
    await db.writeSingle(link.entity, { [column]: next }, { quiet: true });
    return 1;
  }
  if (!stay?.size) return await linkedRows(db, link).update({ [column]: null });
  let changed = 0;
  for (const row of await linkedRows(db, link).select('id', column)) {
    const next = unlinked(row[column]);
    if (next === undefined) continue;
    await db.qx()(link.entity).where({ id: row.id }).update({ [column]: next });
    changed++;
  }
  return changed;
}

/** Deletes the Naming Series counters of the emptied entities; a key another entity also uses is kept. */
async function resetSeries(db, plan) {
  if (!loopar.getRef(NAMING_SERIES)) return [];
  const cleared = new Set(plan.entities.map(key));
  const patterns = (names) => names
    .map((n) => seriesKeyPattern(loopar.getRef(n)?.naming_series))
    .filter(Boolean);
  const mine = patterns(plan.entities);
  if (!mine.length) return [];
  const others = patterns(Object.values(loopar.getRefs()).filter((r) => !cleared.has(key(r.__NAME__))).map((r) => r.__NAME__));

  const reset = [];
  for (const { name } of await db.qx()(NAMING_SERIES).select('name')) {
    if (!mine.some((re) => re.test(name)) || others.some((re) => re.test(name))) continue;
    // A series whose entity keeps records restarts above them anyway (nextSeriesName reads the highest used).
    await db.qx()(NAMING_SERIES).where({ name }).delete();
    reset.push(name);
  }
  return reset;
}

/** Calls `after({ entities, masters })` of every installed app that ships apps/<app>/clear-data.ts. */
async function runAppHooks(plan, onStep) {
  const ran = [];
  const warnings = [];
  for (const app of Object.keys(loopar.installedApps || {}).sort()) {
    const file = findSource(path.join(loopar.pathRoot, 'apps', app, APP_FILE));
    if (!file) continue;
    try {
      const mod = await import(pathToFileURL(file).href);
      const after = mod.default?.after ?? mod.after;
      if (typeof after !== 'function') continue;
      onStep(`Updating ${app}`);
      await after({ entities: [...plan.entities], masters: plan.masters });
      ran.push(app);
    } catch (e) {
      // The records are already gone: report it, the rest of the result stands.
      warnings.push(`${app}/${APP_FILE}: ${e?.message || e}`);
      console.error(`[clear-data] ${app}/${APP_FILE} failed:`, e);
    }
  }
  return { ran, warnings };
}

/**
 * Empties the tenant's transactions (and master data with `masters`) in the
 * current request context. → {
 *   masters, entities: { name: rows deleted }, kept: { name: rows that stay },
 *   children: { name: rows }, attached: { name: rows },
 *   unlinked: { "entity.field": rows }, series: [keys], apps: [names], warnings: [text]
 * }
 */
export async function clearData({ masters = false, onStep = () => {} }: { masters?: boolean; onStep?: (step: string) => void } = {}) {
  const db = loopar.db;
  onStep('Checking what stays and what goes');
  const { plan, kept } = await checkClear({ masters });
  const report = { masters, entities: {}, kept: {}, children: {}, attached: {}, unlinked: {}, series: [], apps: [], warnings: [] };
  const stayOf = (entity) => kept.get(loopar.getRef(entity).__NAME__) || new Set();
  for (const [entity, names] of kept) report.kept[entity] = names.size;

  const tables = new Set([
    ...plan.entities,
    ...plan.children.map((c) => c.entity),
    ...plan.attached,
    ...plan.unlink.filter((l) => !l.single).map((l) => l.entity),
  ]);

  await db.withTransaction(() => withKeysRelaxed(db, tables, async () => {
    // Ids of the records that stay, per entity: their child rows stay too.
    const keptIds = new Map();
    for (const [entity, names] of kept) {
      const ids = [];
      for (const part of chunks([...names])) ids.push(...(await db.qx()(entity).whereIn('name', part).select('id')).map((r) => r.id));
      keptIds.set(entity, ids);
    }
    const sparing = (qb, column, list) => (list?.length ? qb.whereNotIn(column, list) : qb);

    onStep('Unlinking the records that stay');
    for (const link of plan.unlink) {
      add(report.unlinked, `${link.entity}.${link.field}`, await unlinkField(db, link, stayOf(link.target)));
    }

    onStep('Removing history, comments and requests attached to them');
    // The attached records about to go (their own history and comments go too).
    const goneAttached = new Map(); // entity → { names, ids }
    for (const attachedTo of plan.attached) {
      const rows = [];
      for (const entity of plan.entities) {
        rows.push(...await sparing(db.qx()(attachedTo).where({ document: entity }), 'document_name', [...stayOf(entity)]).select('id', 'name'));
      }
      if (rows.length) goneAttached.set(attachedTo, { names: rows.map((r) => r.name).filter((n) => n != null), ids: rows.map((r) => r.id) });
    }
    for (const attachedTo of plan.attached) {
      for (const entity of plan.entities) {
        add(report.attached, attachedTo, await sparing(db.qx()(attachedTo).where({ document: entity }), 'document_name', [...stayOf(entity)]).delete());
      }
      for (const [owner, { names }] of goneAttached) {
        if (owner === attachedTo) continue;
        for (const part of chunks(names)) {
          add(report.attached, attachedTo, await db.qx()(attachedTo).where({ document: owner }).whereIn('document_name', part).delete());
        }
      }
    }
    // Their child rows (e.g. a signature request's signers).
    for (const [childKey, parents] of linkIndex().childParents) {
      const child = loopar.getRef(childKey);
      if (!isTable(child)) continue;
      for (const parent of parents) {
        const gone = goneAttached.get(parent);
        if (!gone) continue;
        for (const part of chunks(gone.ids)) {
          add(report.children, child.__NAME__, await db.qx()(child.__NAME__).where({ parent_document: parent }).whereIn('parent_id', part).delete());
        }
      }
    }

    onStep('Removing child rows');
    for (const { entity, parents } of plan.children) {
      for (const parent of parents) {
        add(report.children, entity, await sparing(db.qx()(entity).where({ parent_document: parent }), 'parent_id', keptIds.get(parent)).delete());
      }
    }

    onStep(`Removing ${plan.masters ? 'transactions and master data' : 'transactions'}`);
    // Every row (soft-deleted ones included) but the ones that stay.
    for (const entity of plan.entities) {
      report.entities[entity] = Number(await sparing(db.qx()(entity), 'id', keptIds.get(loopar.getRef(entity).__NAME__)).delete()) || 0;
    }

    onStep('Restarting numbering');
    report.series = await resetSeries(db, plan);
  }));

  const apps = await runAppHooks(plan, onStep);
  report.apps = apps.ran;
  report.warnings = apps.warnings;
  return report;
}
