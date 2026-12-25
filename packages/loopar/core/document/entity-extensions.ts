'use strict';

/*
 * Entity extensions (1:1, "class table"): an entity of one app adds its own
 * data to another app's entity without the base knowing about it — e.g. the
 * staffing app's Staffing Worker extends the erp's Employee.
 *
 * The extension is declared on the extension entity (Entity fields
 * `extends_entity`, `extends_field`, `extension_label`; ref `__EXTENDS__`).
 * Its rows live in its own table, named as the base record and linked to it
 * through `extends_field`; each base record may or may not have one.
 *
 * The work happens in the extending app: the extension's own list and form.
 * - List: every base record, with whether it has the extension
 *   (`extension_enabled`); or, with `extension_list: "extended"`, only the
 *   base records that have it (an estimate over a Quote lists estimates).
 * - Form (`update?name=<base record>`): a "General" tab with the base form,
 *   its fields as `<base prefix>__<field>` (e.g. `employee__full_name`), and
 *   a tab with the extension's own fields and the `extension_enabled` switch.
 *   No base record, no form (404).
 * - Create: always a new base record with its extension.
 * - Save: base record and extension in one transaction; switching the
 *   extension off deletes its row (its references still checked). Before
 *   the base record is saved the extension may write into it
 *   (`beforeBaseSave(baseDoc, { isNew })` on the extension's model), and the
 *   extension's own save gets the saved base document (`__BASE_DOC__`).
 * - Workflow: the form shows the base record's workflow (state and
 *   transitions run on the base entity).
 * The base entity's own form stays as it is.
 *
 * Base and extension are each read and written with the user's own
 * permissions on that entity.
 */

import { Op } from 'db-env';
import { loopar } from '../loopar.ts';
import { PermissionManager } from '../auth/PermissionManager.ts';
import { rewriteIdentifiers } from './field-rename.ts';
import { relatedLinkField } from './related-list.ts';
import { duplicateValues } from './duplicate.ts';

const SEP = '__';
/** Form switch: the base record has this extension. */
export const ENABLED = 'extension_enabled';

export type Extension = {
  /** The extension entity. */
  entity: string;
  /** The base entity it extends. */
  base: string;
  /** The extension's connection to the base record. */
  field: string;
  label: string;
  /** What the extension's list shows: every base record, or only those extended. */
  list: 'all' | 'extended';
  /** The form's tab that opens first: the base record's (General) or the extension's own. */
  first: 'base' | 'own';
  /** Prefix of the base fields in the extension's form: `<prefix>__<field>`. */
  basePrefix: string;
};

const truthy = (v) => [true, 1, '1', 'true', 'on'].includes(v);
const slug = (entity) => String(entity).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const can = (entity, action, user) => !!PermissionManager.scope(entity, action, user);
const deny = (message) => loopar.throw({ code: 403, message });
const tableOf = (entity) => loopar.getRef(entity)?.__NAME__ || entity;

/** The extension declaration of `entity` (it extends another one), or null. */
export function extendedBy(entity) {
  return loopar.getRef(entity)?.__EXTENDS__ || null;
}

/** `entity` as an extension, resolved (base name, link field), or null. */
export async function extensionInfo(entity): Promise<Extension | null> {
  const declared = extendedBy(entity);
  if (!declared?.entity) return null;
  const base = tableOf(declared.entity);
  const ref = loopar.getRef(entity);
  const field = await relatedLinkField(ref.__NAME__, base, declared.field || null);
  if (!field) {
    console.warn(`[entity-extensions] ${ref.__NAME__} extends ${base} but has no connection to it`);
    return null;
  }
  return { entity: ref.__NAME__, base, field, label: declared.label || ref.__NAME__, list: declared.list === 'extended' ? 'extended' : 'all', first: declared.first === 'own' ? 'own' : 'base', basePrefix: slug(base) };
}

/** Extensions of the base entity `base` (installed apps only). */
export async function extensionsOf(base): Promise<Extension[]> {
  const out: Extension[] = [];
  for (const ref of Object.values(loopar.getRefs() || {})) {
    if (!ref?.__EXTENDS__?.entity || !loopar.utils.compare(ref.__EXTENDS__.entity, base)) continue;
    const ext = await extensionInfo(ref.__NAME__);
    if (ext) out.push(ext);
  }
  return out.sort((a, b) => a.entity.localeCompare(b.entity));
}

/** Name of the extension row of the base record `baseName`, or null. */
export async function extensionRowName(ext: Extension, baseName) {
  if (!baseName) return null;
  const row = await loopar.db.qx()(ext.entity).where({ [ext.field]: baseName }).first('name');
  return row?.name ?? null;
}

const baseKey = (ext: Extension, field) => `${ext.basePrefix}${SEP}${field}`;

/* ---------------------------------------------------------------- structure */

/**
 * A structure with its field names (and the conditions and formulas that
 * name them) renamed by `rename`, without the fields in `skip`.
 */
function renameStructure(structure, rename: (field: string) => string, { skip = new Set<string>(), nodePrefix = '' } = {}) {
  const fields = new Set<string>();
  const collect = (els = []) => els.forEach((el) => { if (el?.data?.name) fields.add(el.data.name); collect(el?.elements); });
  collect(structure);
  const mapPath = (p) => {
    const [head, ...rest] = p.split('.');
    return fields.has(head) ? [rename(head), ...rest].join('.') : null;
  };

  const walk = (els = []) => els
    .filter((el) => !(el?.data?.name && skip.has(el.data.name)))
    .map((el) => {
      const data = { ...(el.data || {}) };
      for (const key of ['formula', 'display_on', 'required_on']) {
        if (typeof data[key] === 'string' && data[key]) data[key] = rewriteIdentifiers(data[key], mapPath);
      }
      if (data.parent && fields.has(data.parent)) data.parent = rename(data.parent);
      if (data.name) data.name = rename(data.name);
      return {
        ...el,
        ...(el.node && nodePrefix ? { node: `${nodePrefix}_${el.node}` } : {}),
        data,
        ...(el.elements ? { elements: walk(el.elements) } : {}),
      };
    });
  return walk(structure);
}

/**
 * The extension's own fields, shown while it is on and required only then
 * (the form validates what it shows; the server validates the record).
 */
function whileEnabled(structure) {
  const requiredOnlyOn = (els = []) => els.map((el) => {
    const data = { ...(el.data || {}) };
    if (data.name && truthy(data.required)) {
      data.required = 0;
      data.required_on = data.required_on ? `${ENABLED} && (${data.required_on})` : ENABLED;
    }
    return { ...el, data, ...(el.elements ? { elements: requiredOnlyOn(el.elements) } : {}) };
  });
  return requiredOnlyOn(structure).map((el) => ({
    ...el,
    data: { ...el.data, display_on: el.data?.display_on ? `${ENABLED} && (${el.data.display_on})` : ENABLED },
  }));
}

/**
 * The base form's slots are filled by the base's own view, which the
 * extension's form doesn't load: they are left out (related lists stay, read
 * from the base entity: see baseRelatedNode).
 */
const withoutSlots = (els = []) => els
  .filter((el) => el?.element !== 'slot')
  .map((el) => (el.elements ? { ...el, elements: withoutSlots(el.elements) } : el));

/**
 * A node of the extension form's General tab (`<base prefix>_<node>`): the
 * base entity and its own node key, or null. A related list there reads the
 * base entity's.
 */
export function baseRelatedNode(ext: Extension, nodeKey) {
  const prefix = `${ext.basePrefix}_`;
  return String(nodeKey || '').startsWith(prefix) ? { entity: ext.base, node: String(nodeKey).slice(prefix.length) } : null;
}

/**
 * True when the base entity's records are named by hand (no naming series,
 * a visible `name` field: a Job Position is its name). Its form then shows
 * that field: editable for a new record, read-only after (names don't change).
 */
function namedByHand(ext: Extension, baseStructure) {
  if (loopar.getRef(ext.base)?.naming_series) return false;
  const find = (els = []) => {
    for (const el of els) {
      if (el?.data?.name === 'name') return el;
      const inner = find(el?.elements);
      if (inner) return inner;
    }
    return null;
  };
  const field = find(baseStructure);
  return !!field && !truthy(field.data?.hidden);
}

/** The base's `name` field as the form shows it: read-only once the record exists. */
const nameReadOnly = (structure, key) => structure.map((el) => ({
  ...el,
  ...(el.data?.name === key ? { data: { ...el.data, readonly: 1 } } : {}),
  ...(el.elements ? { elements: nameReadOnly(el.elements, key) } : {}),
}));

function mergedStructure(ext: Extension, baseStructure, extStructure, { isNew }) {
  const byHand = namedByHand(ext, baseStructure);
  let general = renameStructure(withoutSlots(baseStructure), (f) => baseKey(ext, f), { skip: new Set(byHand ? [] : ['name']), nodePrefix: ext.basePrefix });
  if (byHand && !isNew) general = nameReadOnly(general, baseKey(ext, 'name'));
  const own = renameStructure(extStructure, (f) => f, { skip: new Set(['name', ext.field]) });
  const id = `${slug(ext.entity)}_ext_tabs`;
  const generalTab = { element: 'tab', node: `${id}_general`, data: { label: 'General', key: `${id}_general` }, elements: general };
  // A new record always gets its extension, and so does every record of a
  // list of extended records only: no switch to turn it off.
  const fixed = isNew || ext.list === 'extended';
  const ownTab = {
    element: 'tab',
    node: `${id}_own`,
    data: { label: ext.label, key: `${id}_own` },
    elements: fixed ? own : [
      {
        element: 'switch',
        node: `${id}_enabled`,
        data: { name: ENABLED, label: ext.label, description: `Turn on to keep this record's ${ext.label} data. Turning it off deletes it.` },
      },
      ...whileEnabled(own),
    ],
  };
  return [{
    element: 'tabs',
    node: id,
    data: { key: id, id },
    elements: ext.first === 'own' ? [ownTab, generalTab] : [generalTab, ownTab],
  }];
}

/* --------------------------------------------------------------------- read */

const mergeTitles = (into = {}, from = {}) => {
  for (const [entity, titles] of Object.entries(from || {})) into[entity] = { ...(into[entity] || {}), ...(titles as object) };
  return into;
};

/** Base and extension documents of the base record `name` (null: a new one). */
async function loadPair(ext: Extension, name, user) {
  if (!can(ext.base, name ? 'view' : 'create', user)) deny(`You can't ${name ? 'see' : 'create'} ${ext.base} records.`);
  if (!name) {
    return { baseDoc: await loopar.newDocument(ext.base), extDoc: await loopar.newDocument(ext.entity), enabled: true, isNew: true };
  }
  if (!(await loopar.db.qx()(ext.base).where({ name }).first('name'))) {
    loopar.throw({ code: 404, message: `${ext.base} ${name} not found` });
  }
  const baseDoc = await loopar.getDocument(ext.base, name);
  const rowName = await extensionRowName(ext, name);
  const extDoc = rowName ? await loopar.getDocument(ext.entity, rowName) : await loopar.newDocument(ext.entity);
  return { baseDoc, extDoc, enabled: !!rowName, isNew: false };
}

/** The form data: the extension's fields, the base's prefixed, and the switch. */
async function formData(ext: Extension, { baseDoc, extDoc, enabled, isNew }, raw) {
  const own = raw ? await extDoc.rawValues() : await extDoc.values();
  const base = raw ? await baseDoc.rawValues() : await baseDoc.values();
  const data = {};
  for (const [key, value] of Object.entries(own || {})) if (key !== ext.field) data[key] = value;
  for (const [key, value] of Object.entries(base || {})) if (key !== 'name') data[baseKey(ext, key)] = value;
  // A base named by hand shows its name field (see namedByHand).
  data[baseKey(ext, 'name')] = isNew ? null : baseDoc.name;
  return {
    ...data,
    // The form's record is the base record: its save is checked against the
    // base record's version (the extension row is saved over).
    ...baseDoc.versionStamp(),
    name: isNew ? null : baseDoc.name,
    [ENABLED]: enabled ? 1 : 0,
  };
}

/**
 * The extension form of the base record `name` (null: a new one), shaped as
 * a document's `__meta__()` for render: the extension's meta with the merged
 * structure, the form data and both documents' link titles.
 */
export async function extensionForm(ext: Extension, name, { user = loopar.auth.user() } = {}) {
  const pair = await loadPair(ext, name, user);
  const extMeta = await pair.extDoc.__meta__();
  const baseMeta = await pair.baseDoc.__meta__();
  const structure = mergedStructure(
    ext,
    loopar.utils.JSONparse(baseMeta.Entity.doc_structure, []),
    loopar.utils.JSONparse(extMeta.Entity.doc_structure, []),
    pair,
  );
  const { workflow, Entity: baseEntity } = baseMeta;
  return {
    ...extMeta,
    Entity: {
      ...extMeta.Entity,
      doc_structure: JSON.stringify(structure),
      // A base record that can no longer be changed (submitted, locked) locks the form.
      read_only: truthy(extMeta.Entity.read_only) || truthy(baseEntity.read_only) ? 1 : 0,
      ...(baseEntity.is_submittable ? { is_submittable: 1 } : {}),
    },
    data: await formData(ext, pair, true),
    linkTitles: mergeTitles(await pair.baseDoc.linkTitles(), await pair.extDoc.linkTitles()),
    // The base record's workflow: its transitions run on the base entity, with its own fields.
    ...(workflow && !pair.isNew
      ? { workflow: { ...workflow, entity: ext.base, doc_structure: baseEntity.doc_structure, data: baseMeta.data } }
      : {}),
  };
}

/** The form data of the base record `name` (a cached form loading another record). */
export async function extensionFormData(ext: Extension, name, { user = loopar.auth.user() } = {}) {
  const pair = await loadPair(ext, name, user);
  return {
    data: await formData(ext, pair, false),
    linkTitles: mergeTitles(await pair.baseDoc.linkTitles(), await pair.extDoc.linkTitles()),
  };
}

/** What a new extension form starts with when it duplicates the base record `name` (document/duplicate.ts). */
export async function extensionDuplicate(ext: Extension, name, { user = loopar.auth.user() } = {}) {
  const pair = await loadPair(ext, name, user);
  const data: Record<string, any> = {};
  for (const [key, value] of Object.entries(pair.enabled ? await duplicateValues(pair.extDoc) : {})) {
    if (key !== ext.field) data[key] = value;
  }
  for (const [key, value] of Object.entries(await duplicateValues(pair.baseDoc))) data[baseKey(ext, key)] = value;
  return { data, linkTitles: mergeTitles(await pair.baseDoc.linkTitles(), await pair.extDoc.linkTitles()) };
}

/**
 * The extension's list: every base record (the base entity's list, with its
 * columns, search and filters) plus whether it has the extension. Shaped as
 * the extension entity's list, so its rows open the extension's form.
 */
export async function extensionList(ext: Extension, { data = null, q = null, rowsOnly = false, user = loopar.auth.user() } = {}) {
  if (!can(ext.base, 'list', user)) deny(`You can't list ${ext.base} records.`);
  const filters = ext.list === 'extended'
    ? { name: { [Op.in]: (await loopar.db.qx()(ext.entity).whereNotNull(ext.field).select(ext.field)).map((row) => row[ext.field]) } }
    : {};
  const list = await loopar.getList(ext.base, { data, q, rowsOnly, filters });
  const names = list.rows.map((row) => row.name).filter(Boolean);
  const linked = new Set(
    names.length
      ? (await loopar.db.qx()(ext.entity).whereIn(ext.field, names).select(ext.field)).map((row) => row[ext.field])
      : [],
  );
  for (const row of list.rows) row[ENABLED] = linked.has(row.name) ? 1 : 0;

  const out = { ...list, fields: [...(list.fields || []), ENABLED], labels: [...(list.labels || []), ext.label] };
  if (rowsOnly || !list.Entity) return out;

  // The extension's page (title, module, permissions), showing the base's
  // columns and the extension switch.
  const extMeta = await (await loopar.newDocument(ext.entity)).__meta__(false);
  const structure = [
    ...loopar.utils.JSONparse(list.Entity.doc_structure, []),
    { element: 'switch', node: `${slug(ext.entity)}_ext_list_enabled`, data: { name: ENABLED, label: ext.label, in_list_view: 1 } },
  ];
  return { ...out, Entity: { ...extMeta.Entity, doc_structure: JSON.stringify(structure) } };
}

/* -------------------------------------------------------------------- write */

/** Splits the extension form's input: `{ base, own, enabled }`. */
function splitInput(ext: Extension, input = {}) {
  const base = {};
  const own = {};
  let enabled;
  const prefix = ext.basePrefix + SEP;
  for (const [key, value] of Object.entries(input || {})) {
    if (key === ENABLED) enabled = value;
    else if (key === '__version__') base[key] = value;
    else if (key.startsWith(prefix)) base[key.slice(prefix.length)] = value;
    else if (key !== 'name' && key !== ext.field) own[key] = value;
  }
  return { base, own, enabled };
}

/**
 * Saves the extension form of the base record `name` (null: creates the base
 * record and its extension) in one transaction. → the base record's name.
 */
export async function saveExtensionForm(ext: Extension, name, input, { user = loopar.auth.user() } = {}) {
  const { base, own, enabled: enabledInput } = splitInput(ext, input);
  let baseName = name;

  await loopar.db.withTransaction(async () => {
    // The base record, loaded (not yet saved).
    let baseDoc;
    if (name) {
      if (!(await loopar.db.qx()(ext.base).where({ name }).first('name'))) {
        loopar.throw({ code: 404, message: `${ext.base} ${name} not found` });
      }
      if (!can(ext.base, 'update', user)) deny(`You can't change ${ext.base} records.`);
      // A record's name doesn't change.
      delete base['name'];
      baseDoc = await loopar.getDocument(ext.base, name, base);
    } else {
      if (!can(ext.base, 'create', user)) deny(`You can't create ${ext.base} records.`);
      // Named by its naming series unless the form names it (see namedByHand).
      if (!base['name']) delete base['name'];
      baseDoc = await loopar.newDocument(ext.base, base);
    }

    // Its extension: a new record always gets it.
    const existing = name ? await extensionRowName(ext, name) : null;
    const enabled = !name || (enabledInput === undefined ? !!existing : truthy(enabledInput));

    let extDoc = null;
    if (enabled) {
      if (existing) {
        if (!can(ext.entity, 'update', user)) deny(`You can't change ${ext.label} for this record.`);
        extDoc = await loopar.getDocument(ext.entity, existing, own);
      } else {
        if (!can(ext.entity, 'create', user)) deny(`You can't turn on ${ext.label} for this record.`);
        extDoc = await loopar.newDocument(ext.entity, { ...own });
      }
      // The extension may write into the base record before it is saved.
      if (typeof extDoc.beforeBaseSave === 'function') await extDoc.beforeBaseSave(baseDoc, { isNew: !name });
    }

    await baseDoc.save();
    baseName = baseDoc.name;

    if (!enabled) {
      if (!existing) return;
      if (!can(ext.entity, 'delete', user)) deny(`You can't turn off ${ext.label} for this record.`);
      try {
        await (await loopar.getDocument(ext.entity, existing)).delete({ sofDelete: false });
      } catch (error) {
        loopar.throw(`${ext.label} can't be turned off: ${error?.message || error}`);
      }
      return;
    }

    extDoc.__BASE_DOC__ = baseDoc;
    if (!existing) {
      extDoc[ext.field] = baseName;
      // 1:1 with the base record: named as it (unless the entity numbers its records).
      if (!loopar.getRef(ext.entity)?.naming_series) extDoc.name = baseName;
    }
    await extDoc.save();
  });

  return baseName;
}

/**
 * A deleted base record takes its extension rows along, deleted the same way
 * (soft or for good) in the same transaction; their own references are still
 * checked.
 */
export async function deleteExtensionRows(document, { sofDelete = undefined, force = undefined } = {}) {
  const baseName = document.__DOCUMENT_NAME__ || document.name;
  for (const ext of await extensionsOf(document.__ENTITY__.name)) {
    const rowName = await extensionRowName(ext, baseName);
    if (rowName) await (await loopar.getDocument(ext.entity, rowName)).delete({ sofDelete, force });
  }
}
