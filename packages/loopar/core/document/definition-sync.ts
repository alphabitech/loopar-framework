/**
 * Keeps a tenant's database in step with the entity definitions on disk.
 *
 * The `.def.ts` is the source. Each tenant keeps, per entity, the hash of the
 * definition it last applied (sites/<tenant>/config/definitions.json). When
 * the file says something else (edited by hand, pulled from git, saved on
 * another tenant), the first use of the entity here applies it the way the
 * designer's save does: the structure is normalized, the table altered when
 * the entity has one, and the entity's record takes what the file says: its
 * structure and its settings (the designer reads them from there). That is
 * one more version of the record, so a designer left open from before can't
 * save over the file: its save is refused like any stale one.
 *
 * An entity this tenant has no hash for yet (just installed, from before
 * definitions were files, or never used here since) gets its table aligned
 * with the file — nothing says it matches; a table that does is left as it
 * is. So does its record: an entity renamed in the database keeps the
 * structure it had. The refs already come from the files.
 *
 * Opening an entity in its designer counts as using it (document-manage.ts):
 * the designer shows the record, and saving it writes the file.
 *
 * Only while the source is editable (dev). With the source lock on
 * (production) definitions change through an app install or update.
 */
import { loopar } from "../loopar.ts";
import { fileManage } from "../file-manage.ts";
import { DEFINITION_HASH_PREFIX, parseStructure } from "../global/definition-file.ts";
import { comparable } from "../global/field-policy.ts";
import { sourceLockEnabled } from "../config/core-config.ts";

const STATE_FILE = "definitions";

/** `${tenant}:${entity}` → definition hash already checked against that tenant. */
const verified = new Map<string, string>();

function appliedHashes(): Record<string, string> {
  return fileManage.getConfigFile(STATE_FILE) || {};
}

/** Record that this tenant has applied `hash` of `entity`'s definition (the designer's save, a sync). */
export async function markDefinitionApplied(entity: string, hash: string) {
  if (!loopar.tenantId || !hash) return;
  await fileManage.setConfigFile(STATE_FILE, { ...appliedHashes(), [entity]: hash });
  verified.set(`${loopar.tenantId}:${entity}`, hash);
}

/**
 * Applies `entity` (read from its `.def.ts`, with `__DEF_HASH__`) to the
 * current tenant if it changed since the last time. Returns true when it did.
 */
export async function syncDefinition(entity: Record<string, any>): Promise<boolean> {
  const hash = entity?.__DEF_HASH__;
  if (!hash || !loopar.__installed__ || loopar.installing || !loopar.tenantId) return false;
  if (sourceLockEnabled()) return false;

  const key = `${loopar.tenantId}:${entity.name}`;
  if (verified.get(key) === hash) return false;

  // A hash of the structure alone says nothing of the rest: as if there were none.
  const known = appliedHashes()[entity.name];
  const applied = known?.startsWith(DEFINITION_HASH_PREFIX) ? known : null;
  if (applied === hash) {
    verified.set(key, hash);
    return false;
  }

  const ref = loopar.getRef(entity.name);
  const holderEntity = ref?.__ENTITY__ || entity.__ENTITY__ || "Entity";
  // Not in this tenant's database (an app not installed here): nothing to keep in step.
  if (!(await loopar.db.getValue(holderEntity, "name", entity.name, { ifNotFound: null }))) {
    verified.set(key, hash);
    return false;
  }

  // Applying it uses documents of its holder entity — when the entity is
  // Entity itself, its own: from here they read the file as it is, or the
  // apply would start again inside itself, forever.
  verified.set(key, hash);
  try {
    await applyDefinition(entity, holderEntity, { first: !applied });
  } catch (e) {
    verified.delete(key);
    throw e;
  }
  if (!applied) return false;
  console.log(`[definitions] ${entity.name}: applied its definition file on ${loopar.tenantId}.`);
  return true;
}

/**
 * The designer's save, from the file: normalized structure, table, entity
 * record, refs. `first`: the tenant's first time with it (the refs already come from the file).
 */
async function applyDefinition(entity: Record<string, any>, holderEntity: string, { first = false } = {}) {
  // The entity's own document normalizes the structure as a designer save does
  // (meta fields, elements): the table is built from that, never from the raw file.
  const holder = await loopar.getDocument(holderEntity, entity.name);
  const stored = JSON.stringify(parseStructure(holder.doc_structure));
  holder.doc_structure = parseStructure(entity.doc_structure);
  await holder.normalizeFields();
  const structure = holder.doc_structure;
  const settings = await changedSettings(entity, holderEntity);

  await loopar.db.withTransaction(async () => {
    if (holder.isDBEntity?.()) {
      await loopar.db.makeTable(entity.name, structure, {
        entityMeta: {
          name: entity.name,
          is_static: entity.is_static,
          is_child: entity.is_child,
          is_single: loopar.entityIsSingle(entity),
          is_audited: entity.is_audited,
        },
      });
    }
    if (JSON.stringify(parseStructure(structure)) !== stored) {
      await loopar.db.setValue(holderEntity, "doc_structure", typeof structure === "string" ? structure : JSON.stringify(structure), entity.name);
    }
    for (const [field, value] of Object.entries(settings)) await loopar.db.setValue(holderEntity, field, value, entity.name);
  });

  // The refs (fields, columns) come from the files: read them again.
  if (!first) await loopar.buildRefs();
  await markDefinitionApplied(entity.name, entity.__DEF_HASH__);
}

/** What the file says of the entity besides its structure, where its record says something else. */
async function changedSettings(entity: Record<string, any>, holderEntity: string) {
  const own = new Set(["id", "name", "doc_structure"]);
  const fields = (loopar.getRef(holderEntity)?.__FIELDS__ || []).filter((f) => f in entity && !own.has(f) && !f.startsWith("__"));
  const stored = fields.length ? await loopar.db.getDoc(holderEntity, entity.name, fields) : null;
  const settings: Record<string, unknown> = {};
  const text = (value: unknown) => comparable(value).replace(/^\[\]$/, "");   // an empty list is no value
  for (const field of fields) {
    // A column this tenant doesn't have yet (the framework's update adds it) isn't read either.
    if (!stored || !(field in stored) || text(stored[field]) === text(entity[field])) continue;
    const value = entity[field];
    settings[field] = value && typeof value === "object" ? JSON.stringify(value) : value;
  }
  return settings;
}

/** Forget what was checked (tests, a tenant reset). */
export function resetDefinitionSync() {
  verified.clear();
}
