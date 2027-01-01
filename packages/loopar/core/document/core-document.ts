'use strict'
import { multipleValues, isMarkdownContent } from '../global/element-definition.ts';
import { parseOptionLines, optionsForParent } from '../global/select-options.ts';
import { translateStructure } from '../global/i18n.ts';
import DynamicField from './dynamic-field.ts';
import { inferParentFilter, parseFilters } from './parent-filter.ts';
import { loopar } from '../loopar.ts';
import { withoutReferenceChecks } from './referential-integrity.ts';
import { fileManage } from '../file-manage.ts';
import { parseDocStructure, stripEphemeralDocStructure, injectCookieIndexes } from './tools.ts';
import { FRAMEWORK_OWNED_COLUMN_NAMES, CHILD_POSITION_COLUMN, VERSION_COLUMN, orderChildRows } from '../global/audit.ts';
import { documentManage } from './document-manage.ts';
import { isHashedSecret } from '../global/secrets.ts';
import { nextSeriesName } from './naming-series.ts';
import { guardWorkflowState, workflowFor, describeWorkflow } from './workflow.ts';
import { isSubmittable, describeLifecycle, lockedFieldNames, submitDocument, cancelDocument, amendDocument, assertChildRowsWritable, LIFECYCLE } from './document-lifecycle.ts';
import { computeFormulas, tableRows, applyVirtualFormulas, formulasToApply, virtualDependencies } from '../global/formula.ts';
import { formulaRefValues } from './formula-refs.ts';
import { acceptsFile } from '../global/file-accept.ts';
import { purgePrivateFiles } from '../global/private-files.ts';
import { guardedChanges, comparable, GUARDED_POLICIES, WRITE_POLICY } from '../global/field-policy.ts';
import { policyMapOf, lockStructure } from '../auth/field-access.ts';
import { isSourceDocument, isSourceLocked } from '../auth/source-lock.ts';
import { geoFields, addressText, coordinatesOf, samePlace, roundCoordinate } from '../global/geo.ts';
import { deleteExtensionRows } from './entity-extensions.ts';
import type { DocumentEntity, DocumentProps, EntityRef, StructureNode } from '../types.ts';

const isTrue = (v: unknown) => [1, '1', true, 'true'].includes(v as any);

/** Options of save() (also read by the field write policy and the version check). */
export interface SaveOptions {
  /** Guarded fields this save may change (see authorize()). */
  authorize?: string[];
  /** Write over whatever is stored, without the __version__ check. */
  overwrite?: boolean;
  validate?: boolean;
  [option: string]: unknown;
}

/**
 * Whether saving `incoming` would change the stored child `row`: compares the
 * columns it sends (and its position). Values are compared as text, the way
 * they reach the database; anything that differs is written again.
 */
function childRowChanged(row, incoming, columns) {
  const text = (v) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  for (const [key, value] of Object.entries(incoming)) {
    if (key === "id" || key === "name") continue;
    if (key !== CHILD_POSITION_COLUMN && !columns.has(key)) continue;
    if (Array.isArray(value)) return true;   // nested table: let the row's save handle it
    if (text(value) !== text(row[key])) return true;
  }
  return false;
}

/**
 * Where `name` is defined on a document's class chain (the model, its parents,
 * BaseDocument, CoreDocument): which class and what it is, or null.
 */
function classMember(doc: object, name: string): { owner: string; kind: 'method' | 'accessor' | 'property' } | null {
  for (let proto = Object.getPrototypeOf(doc); proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, name);
    if (!descriptor) continue;
    const kind = typeof descriptor.value === 'function' ? 'method' : descriptor.get || descriptor.set ? 'accessor' : 'property';
    return { owner: proto.constructor?.name || 'the model', kind };
  }
  return null;
}

export default class CoreDocument {

  // A document's fields are properties of its own, defined at load from the
  // entity's doc_structure (#makeField): `doc.customer`, `doc.getCustomer`.
  // Their types come from the entity's definition (<entity>.def.ts): each
  // model merges them with `export default interface X extends FieldsOf<typeof entityDefinition> {}`.

  // Every record has these; the rest of its fields come from its entity
  // (FieldsOf leaves these two out of the entity's fields).
  declare id: number;
  declare name: string;
  /** Set by system flows that write protected/system fields (field policy). */
  declare __SYSTEM_WRITE__?: boolean;
  // Framework-owned columns every record has (global/audit.ts), defined at load.
  declare __created_at__?: string;
  declare __updated_at__?: string;
  declare __deleted_at__?: string | null;
  /** A DOC_STATUS number or its name ("Active"): the ORM stores the number. */
  declare __document_status__?: number | string;
  declare __created_by__?: string;
  declare __version__?: number;
  declare __amended_from__?: string | null;
  /** The lifecycle action being saved: "Submit" | "Cancel" | "Amend" (document-lifecycle.ts). */
  declare __LIFECYCLE__?: string | null;
  /** The workflow transition being saved (workflow.ts). */
  declare __TRANSITION__?: any;
  /** An extension saved from its form: the base record, already saved (entity-extensions.ts). */
  declare __BASE_DOC__?: any;

  declare __ENTITY__: DocumentEntity;
  declare __DOCUMENT_NAME__: string | undefined;
  declare __DATA__: Record<string, any>;
  declare __IS_NEW__: boolean;
  declare __SPACING__: DocumentProps['__SPACING__'];
  declare __ORIGINAL__: Record<string, any> | null | undefined;
  /** The app the document belongs to (setApp). */
  declare __APP__: string;

  #fields: Record<string, DynamicField> = {};
  #protectedPassword = "********";
  // Guarded fields (write_policy protected/system) a verified flow cleared for
  // the next save — see authorize() and #guardFieldPolicy().
  #authorized = new Set();
  #virtualFilled = false;

  constructor(props: DocumentProps) {
    Object.assign(this, props);
  }


  get fields() {
    return this.#fields;
  }

  get protectedPassword() {
    return this.#protectedPassword
  }

  /**
   * Clears `protected` / `system` fields for the NEXT save(). Server code that
   * legitimately changes one (a verified email change, an admin reset) calls
   * this right before assigning; without it save() refuses the change.
   *
   *   user.authorize('email'); user.email = verified; await user.save();
   */
  authorize(...fields) {
    for (const f of fields.flat()) if (f) this.#authorized.add(String(f));
    return this;
  }

  /** Guarded fields as comparable text: secrets decrypted, masks = unchanged. */
  #guardedValues(names, source) {
    const out = {};
    for (const name of names) {
      const field = this.#fields[name];
      if (!field) continue;
      let value = source === 'original' ? this.__ORIGINAL__?.[name] : field.value;
      if (field.element === PASSWORD) {
        if (source === 'current' && (value === this.#protectedPassword)) {
          value = this.__ORIGINAL__?.[name];
          if (loopar.isEncryptedSecret?.(value)) {
            try { value = loopar.decryptSecret(value); } catch { value = ''; }
          }
        } else if (loopar.isEncryptedSecret?.(value)) {
          // Undecryptable (other tenant's key): DynamicField holds '' for it.
          try { value = loopar.decryptSecret(value); } catch { value = ''; }
        }
      }
      // Same normalization both sides: empty → the field default (what the
      // DynamicField holds for a stored NULL), switches → '1' / '0'.
      if (loopar.utils.nullValue(value)) value = field.default_value;
      out[name] = ['switch', 'checkbox'].includes(field.element)
        ? (loopar.utils.trueValue(value) ? '1' : '0')
        : comparable(value);
    }
    return out;
  }

  /**
   * Layer B of the field write policy (global/field-policy.ts). An existing
   * record loaded from the database (`__ORIGINAL__`) may not change a
   * `protected` or `system` field unless authorize() cleared it — whatever
   * path brought the value (a controller doing `doc[field] = body.x`, a
   * getDocument() fed raw input…). Fields flagged `readonly` only in the UI
   * (no write_policy) are reported, not blocked, so they can be migrated.
   */
  async #guardFieldPolicy(args: SaveOptions = {}) {
    // `__ORIGINAL__` exists only for records loaded from the database (singles
    // included, which carry no name and so look "new").
    if (loopar.installing || !this.__ORIGINAL__) return;

    const map = policyMapOf(this.__ENTITY__?.name);
    const names = Object.keys(map).filter((n) => this.#fields[n]);
    if (!names.length) return;

    const original = this.#guardedValues(names, 'original');
    const current = this.#guardedValues(names, 'current');
    const authorized = [...this.#authorized, ...(args.authorize || [])];

    const blocked = guardedChanges(map, original, current, authorized);
    if (blocked.length) {
      const who = loopar.auth?.user?.() || 'guest';
      console.warn(`[field-policy] blocked change of ${this.__ENTITY__.name}/${this.__DOCUMENT_NAME__}: ${blocked.join(', ')} — user=${who}`);
      loopar.throw({
        code: 403,
        title: 'Forbidden',
        message: `These fields can only be changed through a verified flow: ${blocked.join(', ')}.`,
      });
    }

  }

  /** After a successful save the stored values are the new baseline. */
  #rebaseOriginal() {
    if (!this.__ORIGINAL__) return;
    const map = policyMapOf(this.__ENTITY__?.name);
    for (const name of Object.keys(map)) {
      const field = this.#fields[name];
      if (!field || !GUARDED_POLICIES.has(map[name].policy)) continue;
      if (field.element === PASSWORD && field.value === this.#protectedPassword) continue;
      this.__ORIGINAL__[name] = field.value;
    }
    this.#authorized.clear();
  }

  async onLoad() {

  }

  trigger(event, ...args) {
    if (this[event] && typeof this[event] === 'function') {
      this[event](event, ...args);
    }
  }

  async setApp() {
    const __REF__ = this.__ENTITY__.__REF__;
    const doc = this as Record<string, any>; // fields some entities have (builders, Module)

    if (loopar.installing) {
      this.__APP__ = loopar.installingApp as string;
      return;
    }

    if (this.__ENTITY__.name === "App") {
      this.__APP__ = this.name;
    } else if (doc.is_builder) {
      // Builder entities resolve their app through the module.
      if (this.name === "Entity") {
        this.__APP__ = "loopar";
      } else {
        this.__APP__ ??= await loopar.db.getValue("Module", "app_name", doc.module);
      }
    } else if (this.__ENTITY__.name === "Module") {
      this.__APP__ = doc.app_name;
    } else {
      if (__REF__?.__APP__) {
        this.__APP__ = __REF__.__APP__;
      } else {
        this.__APP__ ??= await loopar.db.getValue("Module", "app_name", this.__ENTITY__.module);
      }
    }
  }

  async __init__(ifNotFound?: unknown) {
    await this.#makeFields(loopar.utils.JSONparse(this.__ENTITY__.doc_structure, []));

    this.#defineFrameworkOwnedProps();

    if (this.__DATA__ && this.__DATA__.doc_structure) {
      const parsed = JSON.parse(this.__DATA__.doc_structure);
      // Incoming structures (designer save) may carry render-injected
      // payloads (getList rows, preloads, cookie indexes) — don't persist them.
      this.__DATA__.doc_structure = JSON.stringify(
        stripEphemeralDocStructure(parsed.filter(field => (field.data || {}).name !== ID))
      );
    }

    await this.setApp();
    await this.onLoad();
  }

  async #makeField({ field, fieldName = field.data.name, value = null }: { field: StructureNode; fieldName?: string; value?: any }) {
    const nameToGet = (name) => {
      return loopar.utils.Capitalize(name.replaceAll(/_./g, match => match.charAt(1).toUpperCase()))
    }

    const checkIfFieldExistLikeAttribute = Object.getOwnPropertyDescriptor(this, fieldName);

    if(checkIfFieldExistLikeAttribute) {
      loopar.throw(`
        The field name ${fieldName} is already used as attribute of the ${this.__ENTITY__.name} document
        please change the name of the field in the doc_structure of the ${this.__ENTITY__.name} Entity
        or rename your attribute in the ${this.__ENTITY__.name} class.
      `)
    }

    if (!this.#fields[fieldName]) {
      this.#assertNoMemberCollision(fieldName, `get${nameToGet(fieldName)}`);

      if (field.element === FORM_TABLE) {
        const val = loopar.utils.isJSON(value) ? JSON.parse(value) : value;

        this.#fields[fieldName] = new DynamicField(
          field,
          (Array.isArray(val) && val.length > 0) ? value : this.__DATA__[fieldName]
        );
      } else {
        this.#fields[fieldName] = new DynamicField(field, value || this.__DATA__[fieldName]);
      }

      Object.defineProperty(this, `get${nameToGet(fieldName)}`, {
        get: () => {
          return this.#fields[fieldName];
        }
      });

      if(field.element === FORM_TABLE) {
        Object.defineProperty(this, fieldName, {
          get: async () => {
            const field = this.#fields[fieldName];
            const currentValue = field.value;
            // Not loaded yet: the stored rows. An empty list the code assigned
            // is "no rows" (it must not read the stored rows back).
            if((!currentValue || currentValue.length === 0) && !this.__IS_NEW__ && !field.__ASSIGNED__) {
              return await this.getChildRawValues(field.options);
            }
            return field.value;
          },
          set: (val) => {
            if (Array.isArray(val)) {
              this.#fields[fieldName].value = val;
              this.#fields[fieldName].__ASSIGNED__ = true;
            } else {
              const v = loopar.utils.isJSON(val) ? JSON.parse(val) : [];
              if (Array.isArray(v)) {
                this.#fields[fieldName].value = v;
                this.#fields[fieldName].__ASSIGNED__ = true;
              }
            }
          },
          configurable: false,
          enumerable: true 
        });
      }else{
        Object.defineProperty(this, fieldName, {
          get: () => {
            return this.#fields[fieldName].value;
          },
          set: (val) => {
            this.#fields[fieldName].value = val;
          },
          configurable: false,
          enumerable: true 
        });
      }
    }
  }

  /**
   * Each field becomes two properties of the instance: `<field>` (its value)
   * and `get<Field>` (its DynamicField). An instance property hides a member
   * of the class with the same name, so a model method `getHmacKey()` stops
   * existing for a document with a field `hmac_key` ("is not a function" far
   * from the cause). Refuse it at load, naming both sides.
   *
   * A field over a class METHOD of the same name is refused too. A field over
   * an accessor is how a model may declare a fallback (`get is_builder()`):
   * the field's value wins, as it always did.
   */
  #assertNoMemberCollision(fieldName: string, getterName: string) {
    const entity = this.__ENTITY__?.name;
    const getter = classMember(this, getterName);
    if (getter) {
      loopar.throw({
        code: 500,
        title: 'Field name collision',
        message: `The field "${fieldName}" of ${entity} defines "${getterName}" on its documents, which hides `
          + `the ${getter.kind} ${getter.owner}.${getterName}. Rename the ${getter.kind} (for example `
          + `resolve${getterName.slice(3)}) or the field.`,
      });
    }
    const field = classMember(this, fieldName);
    if (field?.kind === 'method') {
      loopar.throw({
        code: 500,
        title: 'Field name collision',
        message: `The field "${fieldName}" of ${entity} hides the method ${field.owner}.${fieldName}. Rename the field or the method.`,
      });
    }
  }

  getDocypeStructure() {
    return loopar.utils.JSONparse(this.__ENTITY__.doc_structure, []).filter(field => field.data.name !== ID);
  }

  /**
   * Define `id` and the audit columns (`__created_at__`, …) as getter/setter
   * pairs backed by __DATA__ — like #makeField minus the DynamicField wrapper.
   * Safe for non-auditable entities (getters resolve to undefined) and
   * idempotent (never clobbers an already-defined property).
   */
  #defineFrameworkOwnedProps() {
    for (const name of FRAMEWORK_OWNED_COLUMN_NAMES) {
      if (Object.getOwnPropertyDescriptor(this, name)) continue;
      Object.defineProperty(this, name, {
        get: () => this.__DATA__?.[name],
        set: (val) => {
          if (!this.__DATA__) this.__DATA__ = {};
          this.__DATA__[name] = val;
        },
        configurable: false,
        enumerable: true,
      });
    }
  }

  async #makeFields(fields = this.getDocypeStructure()) {
    const entityFields = this.__ENTITY__.__REF__.__FIELDS__;
    // Virtual fields have no column (not in __FIELDS__) but are fields of the document.
    const virtuals = this.virtualFieldMap();

    await Promise.all(fields.map(async (field) => {
      if ((fieldIsWritable(field) || field.element === FORM_TABLE) && (entityFields.includes(field.data.name) || field.data?.name in virtuals)) {
        if(field.element !== SLOT || field.data.writable)
          await this.#makeField({ field });
      }

      await this.#makeFields(field.elements || []);
    }));
  }

  /** Virtual fields of this entity: `{ fieldName: formula | null }` (global/formula.ts). */
  virtualFieldMap(): Record<string, string | null> {
    return this.__ENTITY__?.__REF__?.__VIRTUAL__ || loopar.getRef(this.__ENTITY__?.name)?.__VIRTUAL__ || {};
  }

  /**
   * The static method that computes the virtual field `name` (no formula):
   * `get<FieldCamelCase>` on the model class — `hours_logged` →
   * `static async getHoursLogged(rows)`. Static, so it never meets the
   * instance accessor `get<Field>` that every field gets (its DynamicField).
   */
  static virtualGetter(name) {
    return `get${loopar.utils.Capitalize(String(name).replaceAll(/_./g, (m) => m.charAt(1).toUpperCase()))}`;
  }

  /**
   * Fields of the model computed by its static getters, in place:
   * `static get<Field>(rows, self)`, called ONCE with every row that has a
   * `name`.
   *
   *   lists (self undefined)  rows = plain rows   → `{ [name]: value }`
   *   a form (self = the document)  rows = [self] → the value itself, or
   *                                                 the same `{ [name]: value }`
   *
   * With `self`, a plain value (number, text, boolean, null) is the record's
   * value and an object is the `{ name: value }` map. No getter, or a name
   * the map doesn't answer: null.
   */
  async #modelVirtuals(rows, names, self = undefined) {
    const Model = this.constructor;
    const selves = rows.filter((row) => row && row.name !== null && row.name !== undefined && row.name !== "");
    const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
    for (const field of names) {
      const getter = Model[CoreDocument.virtualGetter(field)];
      const answer = typeof getter === "function" && selves.length ? await getter.call(Model, selves, self) : null;
      const values = isMap(answer) ? answer : (self && selves.length ? { [self.name]: answer } : {});
      for (const row of rows) {
        if (row) row[field] = values[row.name] ?? null;
      }
    }
  }

  /**
   * Computes the virtual fields of `rows`, in place: the model's static
   * getters first (in the order the fields are declared), then the virtual
   * formulas, which may read them. `fields`: the virtual fields wanted
   * (default: all); a model field a wanted formula reads is computed too.
   */
  async applyVirtualValues(rows, fields = null) {
    return await this.#applyVirtual(rows, fields);
  }

  async #applyVirtual(rows: Record<string, any>[], fields: string[] | null = null, { model = true } = {}) {
    const virtuals = this.virtualFieldMap();
    const wanted = new Set<string>((fields || Object.keys(virtuals)).filter((name) => name in virtuals));
    if (!wanted.size || !Array.isArray(rows) || !rows.length) return rows;

    const formulas = Object.fromEntries(Object.entries(virtuals).filter(([, formula]) => formula));
    // What the wanted formulas read, through other virtual formulas too.
    const pending = [...wanted].filter((name) => formulas[name]);
    while (pending.length) {
      const name = pending.pop();
      for (const dep of virtualDependencies({ [name]: formulas[name] })) {
        if (dep in virtuals && !wanted.has(dep)) {
          wanted.add(dep);
          if (formulas[dep]) pending.push(dep);
        }
      }
    }

    const byModel = Object.keys(virtuals).filter((name) => wanted.has(name) && !virtuals[name]);
    if (model && byModel.length) await this.#modelVirtuals(rows, byModel);

    if ([...wanted].some((name) => formulas[name])) {
      // Fields of linked records (`link.field`): one query per connection for all the rows.
      const refsOf = await formulaRefValues(this.__ENTITY__.name, formulas, rows);
      applyVirtualFormulas(formulas, rows, refsOf);
    }
    return rows;
  }

  /**
   * The record's virtual fields, computed once per document instance. The
   * static getters receive the document itself as its "self".
   */
  async #fillVirtualFields() {
    if (this.#virtualFilled) return;
    this.#virtualFilled = true;

    const names = Object.keys(this.virtualFieldMap()).filter((name) => this.#fields[name]);
    if (!names.length) return;

    const row = { id: this.id, name: this.name };
    for (const field of Object.values(this.#fields)) {
      if (field.element !== FORM_TABLE) row[field.name] = field.value;
    }
    // The model's getters see the document; formulas see its values.
    const model = names.filter((name) => !this.virtualFieldMap()[name]);
    if (model.length) {
      await this.#modelVirtuals([this], model, this);
      for (const name of model) row[name] = this.#fields[name].value;
    }
    await this.#applyVirtual([row], names.filter((name) => this.virtualFieldMap()[name]), { model: false });
    for (const name of names) this.#fields[name].value = row[name] ?? null;
  }

  nameIsNull() {
    return (!this.name || this.name === "undefined") || this.name.length === 0;
  }

  /** A new record whose name comes from the entity's naming series. */
  get #usesNamingSeries() {
    return this.__IS_NEW__ && !this.__ENTITY__.is_single && !!this.__ENTITY__.naming_series && this.nameIsNull();
  }

  setUniqueName() {
    if (this.#usesNamingSeries) return;
    if (this.nameIsNull() && (this.__IS_NEW__ || this.__ENTITY__.is_single) && (this as Record<string, any>).getName?.hidden === 1) {
      this.name = loopar.utils.randomString(12);
    }
  }

  async __ID__() {
    // Trust the cached id when set. The DB fallback covers a just-inserted
    // doc (id not pushed back to `this`) and a stale ref cache that didn't
    // SELECT `id` — without it deleteChildRecords would bind `undefined`.
    if (this.id != null) return this.id;
    // No name yet (a new document): no row, so no id. Looking it up with an
    // empty name answers the table's FIRST row, and a new form showed that
    // record's child rows as its own.
    const name = this.__DOCUMENT_NAME__;
    if (name == null || name === "") return null;
    return await loopar.db.getValue(this.__ENTITY__.name, "id", name) ?? null;
  }

  /** Child entities of this document (its form tables) that have a table. */
  async #childEntities() {
    const out = [];
    for (const entity of Object.keys(this.childValuesReq)) {
      if (entity !== this.name && await loopar.db.hasTable(entity)) out.push(entity);
    }
    return out;
  }

  /** Query of the rows of `entity` that belong to this document (`parentId`). */
  #childRows(entity, parentId) {
    // A missing parent matches nothing (never every row of the entity).
    if (parentId == null) return loopar.db.qx()(entity).whereRaw("1 = 0");
    return loopar.db.qx()(entity).where({ parent_id: parentId, parent_document: this.__ENTITY__.name });
  }

  async deleteChildRecords() {
    const parentId = await this.__ID__();
    if (parentId == null) return;
    for (const entity of await this.#childEntities()) {
      await this.#childRows(entity, parentId).delete();
    }
  }

  /**
   * Writes the child tables sent with this document (tables not sent, not an
   * array, are left as they are). Rows are matched by `name` against the ones
   * this document already has:
   *   - unchanged rows (same values, same place) are not written at all;
   *   - changed rows are updated in place, keeping their `id` and `name`;
   *   - new rows are inserted (the name a client made up is replaced);
   *   - rows no longer sent are deleted.
   * Every written row goes through its own model (`save()`), so its
   * validations, formulas and hooks run. Its place in the list is stored in
   * CHILD_POSITION_COLUMN. Runs inside save()'s transaction.
   */
  async #writeChildren(args) {
    const parentId = await this.__ID__();
    const parentDocument = this.__ENTITY__.name;
    const cleanParentId = Number.isFinite(+parentId) ? parseInt(parentId, 10) : parentId;
    const saveArgs = args.forceChildren ? { forceChildren: true } : undefined;

    for (const entity of await this.#childEntities()) {
      const value = this.childValuesReq[entity];
      const rows = loopar.utils.isJSON(value) ? JSON.parse(value) : Array.isArray(value) ? value : null;
      if (!rows) continue;

      const existing = new Map<string, Record<string, any>>(
        (await this.#childRows(entity, parentId).select("*")).map(row => [String(row.name), row])
      );
      const columns = new Set(loopar.getRef(entity)?.__FIELDS__ || []);
      const sent = new Set();
      const writes = [];

      for (const [position, row] of rows.entries()) {
        const current = row?.name != null ? existing.get(String(row.name)) : null;
        const data = { ...row, parent_document: parentDocument, parent_id: cleanParentId, [CHILD_POSITION_COLUMN]: position };

        if (current && !sent.has(String(row.name))) {
          sent.add(String(row.name));
          if (!childRowChanged(current, data, columns)) continue;
          writes.push({ name: current.name, data: { ...current, ...data, id: current.id, name: current.name }, original: current });
        } else {
          writes.push({ name: null, data: { ...data, id: null, name: loopar.utils.randomString(15) } });
        }
      }

      const removed = [...existing.keys()].filter(name => !sent.has(name));
      if (removed.length) {
        // Removed rows skip the ORM: a submitted parent's rows stay as they are.
        await assertChildRowsWritable(this.__ENTITY__.name, this.__DOCUMENT_NAME__, entity);
        await this.#childRows(entity, parentId).whereIn("name", removed).delete();
      }

      for (const { name, data, original } of writes) {
        // Existing rows carry their stored values: the child entity's
        // protected/system fields are checked on save like any record's.
        const document = await documentManage.newDocument(entity, data, name || undefined, false, null, undefined, original ? { ...original } : null);
        await document.save(saveArgs);
      }
    }
  }

  /**
   * Entities with a place (global/geo.ts): the address fills the
   * coordinates. Looked up when the record has no point yet, or when its
   * address changed and nobody moved the point in the same save (a point
   * placed by hand is kept). A lookup that finds nothing changes nothing.
   */
  async #locate() {
    if (loopar.installing || this.__ENTITY__.is_single) return;
    const geo = geoFields(this.__ENTITY__.doc_structure);
    // Computed coordinates (a formula, a linked record's) are not ours to set.
    if (!geo?.address.length || !geo.editable) return;

    const latitude = this.#fields[geo.latitude], longitude = this.#fields[geo.longitude];
    const address = addressText(Object.fromEntries(geo.address.map((name) => [name, this.#fields[name]?.value])), geo.address);
    if (!address) return;

    const point = coordinatesOf(latitude.value, longitude.value);
    if (point) {
      if (this.__IS_NEW__) return;
      const [stored] = await loopar.db.getAll(this.__ENTITY__.name, [geo.latitude, geo.longitude, ...geo.address], { name: this.__DOCUMENT_NAME__ });
      if (!stored) return;
      const moved = !samePlace(point, coordinatesOf(stored[geo.latitude], stored[geo.longitude]));
      if (moved || addressText(stored, geo.address) === address) return;
    }

    try {
      const place = await (await loopar.getDocument('Maps')).geocode(address);
      if (!place) return;
      latitude.value = roundCoordinate(place.latitude);
      longitude.value = roundCoordinate(place.longitude);
    } catch (e) {
      console.warn(`[geo] ${this.__ENTITY__.name}: address not located:`, e?.message || e);
    }
  }

  async save(options?: SaveOptions): Promise<any> {
    const args: SaveOptions = options || {};
    const validate = args.validate !== false;

    this.setUniqueName();
    // Workflow entities: the state only changes through a transition.
    await guardWorkflowState(this);
    // Computed fields: beforeSave sees them already computed, and they are
    // computed again after it, so whatever it changed is reflected and a
    // client-sent value never reaches the database.
    await this.#applyFormulas();
    const hooks = this as any; // optional model hooks
    hooks.beforeSave && await hooks.beforeSave();
    await this.#locate();
    await this.#applyFormulas();
    // Field write policy, layer B: after beforeSave (it may authorize).
    await this.#guardFieldPolicy(args);
    // The series number is reserved only after validation passes, so a
    // rejected save doesn't burn a number.
    const seriesPending = this.#usesNamingSeries;
    if (validate) await this.validate({ skipName: seriesPending });
    // Uploaded files are checked before anything is written.
    this.#checkUploads();
    // The number is committed on its own (naming-series.ts), so it is taken
    // before the transaction opens: inside it, the save would hold one
    // connection while waiting for another. SQLite has a single connection:
    // there it is taken inside the transaction.
    const seriesName = seriesPending && !loopar.db.isSQLiteLike
      ? await nextSeriesName(this.__ENTITY__.name, this.__ENTITY__.naming_series)
      : null;
    // The record and its child rows are written together or not at all.
    await loopar.db.withTransaction(async () => {
      if (seriesPending) this.name = seriesName ?? await nextSeriesName(this.__ENTITY__.name, this.__ENTITY__.naming_series);
      await this.#hashSecrets();

      if (this.__ENTITY__.is_single) {
        await loopar.db.writeSingle(this.__ENTITY__.name, this.stringifyValues(true), { expectedVersion: this.#expectedVersion(args) });
        this.__DOCUMENT_NAME__ = this.name;
      } else if (this.__IS_NEW__) {
        await loopar.db.insertRow(this.__ENTITY__.name, this.stringifyValues(true));
        this.__DOCUMENT_NAME__ = this.name;
      } else {
        const data = this.valuesToSetDataBase(true);

        if (Object.keys(data).length) {
          // Applies only over the version this document was read from.
          await loopar.db.updateRow(
            this.__ENTITY__.name,
            this.__DOCUMENT_NAME__,
            data,
            { expectedVersion: this.#expectedVersion(args) }
          );
        }
      }

      if (!loopar.installing || args.forceChildren) await this.#writeChildren(args);
    });

    const uploadedRefs = await this.saveFiles();
    if (uploadedRefs.length > 0) {
      await this.#patchUploadedFileRefs(uploadedRefs);
    }


    if (this.installerApp && !loopar.installing) {
      const app = await loopar.getDocument("App", this.installerApp, null, { ifNotFound: null });
      if (app) await app.bump("patch");
    }

    this.#rebaseOriginal();

    hooks.afterSave && await hooks.afterSave();
    // What this save (and its hooks) stored is now what the instance holds.
    await this.syncVersion();
  }

  /**
   * The `__version__` this document was read from — the stored one, or the
   * one the form that sent the data was loaded with. Null = no check: new
   * records, installs, tables without the column, and
   * `save({ overwrite: true })` for code that knowingly writes over whatever
   * is stored.
   */
  #expectedVersion(args: SaveOptions = {}) {
    if (args.overwrite || loopar.installing || this.#hasNoRow) return null;
    const version = this.__DATA__?.[VERSION_COLUMN];
    return version === undefined || version === null || version === '' ? null : version;
  }

  /**
   * Adopts the stored version of this record. save() does it when it ends;
   * call it after writing this record's own row behind the instance
   * (loopar.db.setValue…), or its next save() is rejected as stale.
   */
  async syncVersion() {
    if (loopar.installing || (!this.__ENTITY__.is_single && !this.__DOCUMENT_NAME__)) return;
    const version = await loopar.db.rowVersion(this.__ENTITY__.name, this.__DOCUMENT_NAME__);
    if (version !== null) this.__DATA__[VERSION_COLUMN] = version;
  }

  /** A new record. A single has one record and is opened without a name, so it always reads as new. */
  get #hasNoRow() {
    return this.__IS_NEW__ && !this.__ENTITY__.is_single;
  }

  /** `{ __version__ }` for the client: a form sends it back with its save. */
  versionStamp() {
    const version = this.__DATA__?.[VERSION_COLUMN];
    return version === undefined || version === null || this.#hasNoRow ? {} : { [VERSION_COLUMN]: Number(version) };
  }

  /**
   * The app this record installs into (entity flagged `include_in_installer`
   * AND the record carries an `app`), or null. Single source of truth for
   * both bumping the app version on save and scoping uploaded files
   * (`getFileScopeApp`), so a record and its assets never drift apart.
   */
  get installerApp() {
    const app = (this as Record<string, any>).app;
    return (this.__ENTITY__?.include_in_installer === 1 && app) ? app : null;
  }

  /**
   * App scope for files saved through this document: null → tenant
   * `{site}/uploads`; installer records → `apps/{app}/uploads` so assets
   * travel with the app. `Entity` overrides it (design-time content resolved
   * from `module`). Async because subclasses may need a DB lookup.
   */
  async getFileScopeApp() {
    return this.installerApp;
  }

  /**
   * Persist files that arrived with the request — `__REQ_FILES__` (multipart
   * binaries) and `__REMOTE_FILES__` (URL imports from the picker's "Web"
   * origin). Both scoped by `getFileScopeApp()`; returns uniform refs so
   * `#patchUploadedFileRefs` can backfill fields that reference by name.
   */
  async saveFiles() {
    const app = await this.getFileScopeApp();
    const uploadedRefs = [];

    const files = this.__DATA__.__REQ_FILES__ || [];
    for (const file of files) {
      const field = this.uploadFieldOf(file);
      // Private fields: tenant storage (never inside an app's repo), owned by this record.
      const ref = isTrue(field?.data?.private)
        ? await this._processFile(file, null, { private: true, owner: { entity: this.__ENTITY__.name, name: this.__DOCUMENT_NAME__ ?? this.name, field: field.data.name } })
        : await this._processFile(file, app);
      if (ref) uploadedRefs.push(ref);
    }

    for (const remote of this.#remoteFilesFromData()) {
      const ref = await this._processRemoteFile(remote, app);
      if (ref) uploadedRefs.push(ref);
    }

    // Bare URLs assigned server-side → reference assets (rewrites its own fields).
    await this.#importUrlFileFields(app);

    return uploadedRefs;
  }

  /**
   * Normalize file-type fields holding a bare `http(s)://` string (assigned
   * server-side, e.g. an OAuth avatar) into the canonical `[{ name, src, … }]`
   * via a File Manager *reference* import. Runs after the row is written,
   * re-persists only converted fields, idempotent; on failure the raw URL
   * stays (display resolvers tolerate it).
   */
  async #importUrlFileFields(app) {
    const FILE_ELEMENTS = new Set([FILE_INPUT, IMAGE_INPUT]);
    const isRawUrl = (v) => typeof v === 'string' && /^https?:\/\//i.test(v.trim());

    const fieldNames = [];
    const collect = (nodes = []) => {
      for (const node of nodes) {
        if (node?.data?.name && FILE_ELEMENTS.has(node.element)) {
          fieldNames.push(node.data.name);
        }
        collect(node.elements || []);
      }
    };
    collect(this.getDocypeStructure());

    const patches = {};
    for (const fieldName of fieldNames) {
      const value = this.__DATA__?.[fieldName] ?? this[fieldName];
      if (!isRawUrl(value)) continue;

      const url = value.trim();
      let ref = null;
      try {
        ref = await this._processRemoteFile({ url, mode: 'reference' }, app);
      } catch (err) {
        console.warn(
          `[core-document] URL import failed for ${this.__ENTITY__.name}.${fieldName}:`,
          err?.message
        );
      }
      if (!ref) continue;

      patches[fieldName] = JSON.stringify([{
        name: ref.name,
        src: ref.src,
        previewSrc: ref.previewSrc,
        type: ref.type,
        size: ref.size,
      }]);
      this.__DATA__[fieldName] = patches[fieldName];
      this[fieldName] = patches[fieldName];
    }

    if (Object.keys(patches).length > 0) {
      await loopar.db.updateRow(
        this.__ENTITY__.name,
        this.__DOCUMENT_NAME__,
        patches,
        this.__ENTITY__.is_single
      );
    }
  }

  /** Parse `__REMOTE_FILES__` (JSON of `{ name, url, mode }`, staged by base-form.jsx). */
  #remoteFilesFromData() {
    const raw = this.__DATA__.__REMOTE_FILES__;
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /** The file fields of this entity (file_input, image_input, file_uploader). */
  #fileFields() {
    const FILE_ELEMENTS = new Set([FILE_INPUT, IMAGE_INPUT]);
    return loopar.utils.fieldList(this.getDocypeStructure()).filter(f => f?.data?.name && FILE_ELEMENTS.has(f.element));
  }

  /**
   * The field an uploaded binary belongs to: the file field whose value lists
   * a not-yet-stored entry (`{ name, size, type }`, no src) with that name.
   */
  uploadFieldOf(file) {
    const clean = (n) => String(n ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
    const raw = String(file?.originalname ?? file?.name ?? '');
    const names = new Set([clean(raw), clean(Buffer.from(raw, 'latin1').toString('utf8'))]);
    return this.#fileFields().find(f => {
      const value = this.__DATA__?.[f.data.name] ?? this[f.data.name];
      const items = loopar.utils.isJSON(value) ? JSON.parse(value) : (Array.isArray(value) ? value : []);
      return (Array.isArray(items) ? items : [items]).some(item => item && !item.src && names.has(clean(item.name)));
    }) || null;
  }

  /**
   * Uploads must match their field: its `accept` list (".pdf", "image/*"…)
   * is enforced here, not only by the browser, and a private field takes
   * uploads only (no URL imports).
   */
  #checkUploads() {
    const files = this.__DATA__?.__REQ_FILES__ || [];
    for (const file of files) {
      const field = this.uploadFieldOf(file);
      if (field && !acceptsFile(field.data.accept, file)) {
        loopar.throw(`${field.data.label || field.data.name}: this type of file is not accepted.`);
      }
    }
    for (const field of this.#fileFields().filter(f => isTrue(f.data.private))) {
      const value = this.__DATA__?.[field.data.name];
      const items = loopar.utils.isJSON(value) ? JSON.parse(value) : [];
      if ((Array.isArray(items) ? items : [items]).some(item => item?.importPending)) {
        loopar.throw(`${field.data.label || field.data.name}: private files can only be uploaded, not imported from a URL.`);
      }
    }
  }

  /** Import one URL via File Manager `remoteImport` (mode reference/download). Returns the ref or null. */
  async _processRemoteFile(remote, app = null) {
    if (!remote || !remote.url) return null;

    const fileManager = await loopar.newDocument("File Manager");
    fileManager.remoteImport = {
      url: remote.url,
      name: remote.name,
      mode: remote.mode,
    };
    if (app) fileManager.app = app;
    await fileManager.save();

    try {
      const ref = JSON.parse(fileManager.file_ref || '[{}]')[0] || {};
      if (ref.src) {
        return {
          name: fileManager.name,
          src: ref.src,
          previewSrc: ref.previewSrc,
          type: ref.type || fileManager.type,
          size: ref.size || fileManager.size,
        };
      }
    } catch {}
    return null;
  }

  /** Upload one binary via File Manager (active driver). Returns the ref or null. `app` = scope. */
  async _processFile(file, app = null, { private: isPrivate = false, owner = null } = {}) {
    const fileManager = await loopar.newDocument("File Manager");
    // The name the client listed in the field value (before any renaming).
    const uploadedAs = String(file?.originalname ?? '');
    if (isPrivate) {
      fileManager.visible = 'private';
      fileManager.owner = owner;
    }
    fileManager.reqUploadFile = file;
    if (app) fileManager.app = app;
    await fileManager.save();

    try {
      const ref = JSON.parse(fileManager.file_ref || '[{}]')[0] || {};
      if (ref.src) {
        return {
          uploadedAs: fileManager.normalizeFileName(Buffer.from(uploadedAs, 'latin1').toString('utf8')),
          name: fileManager.name,
          src: ref.src,
          previewSrc: ref.previewSrc,
          type: ref.type || fileManager.type,
          size: ref.size || fileManager.size,
        };
      }
    } catch {}
    return null;
  }

  /**
   * The client strips `src` when serializing file refs (keeps `{ name, size,
   * type }` — see base-form.jsx#buildDesignerToSave), so after upload the
   * saved doc has dangling refs the renderer can't resolve for non-local
   * drivers. Walk every JSON string field on __DATA__, inject src/previewSrc
   * into refs matching an uploaded name, and re-persist. Only file-ref-shaped
   * objects (missing `src`) are touched.
   */
  async #patchUploadedFileRefs(uploadedRefs) {
    // Keyed by the name the client listed: a stored file may have been renamed
    // (collision, private token) — the value keeps the visible name, gets the src.
    const byName = new Map<string, any>(uploadedRefs.map(r => [r.uploadedAs || r.name, r]));

    const isFileRefShape = (obj) =>
      obj && typeof obj === 'object' && !Array.isArray(obj)
      && typeof obj.name === 'string'
      && (obj.size !== undefined || obj.type !== undefined || obj.importPending === true)
      && !obj.src;

    let touched = false;

    const walk = (node) => {
      if (Array.isArray(node)) {
        for (const item of node) {
          if (isFileRefShape(item) && byName.has(item.name)) {
            const r = byName.get(item.name);
            item.src = r.src;
            item.previewSrc = r.previewSrc;
            
            if (item.importPending) delete item.importPending;
            touched = true;
          }
          walk(item);
        }
      } else if (node && typeof node === 'object') {
        for (const k of Object.keys(node)) {
          walk(node[k]);
        }
      }
    };

    const patches = {};
    for (const [key, value] of Object.entries(this.__DATA__ || {})) {
      if (typeof value !== 'string') continue;
      const trimmed = value.trimStart();
      if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) continue;

      let parsed;
      try { parsed = JSON.parse(value); } catch { continue; }

      touched = false;
      walk(parsed);

      if (touched) {
        patches[key] = JSON.stringify(parsed);
        this.__DATA__[key] = patches[key];
      }
    }

    if (Object.keys(patches).length > 0) {
      await loopar.db.updateRow(
        this.__ENTITY__.name,
        this.__DOCUMENT_NAME__,
        patches,
        this.__ENTITY__.is_single
      );
    }
  }

  fieldsName() {

  }

  async validate({ skipName = false } = {}) {
    const values = Object.fromEntries(Object.values(this.#fields).map(field => [field.name, field.formattedValue]));
    const virtuals = this.virtualFieldMap();
    const errors = Object.values(this.#fields)
      .filter(field => field.name !== ID && !(skipName && field.name === "name") && !(field.name in virtuals)).map(e => e.validate(values))
      .filter(e => !e.valid).map(e => e.message);

    const selectTypes = await this.validateLinkDocuments();
    !loopar.installing && errors.push(...selectTypes);
    const tree = this as any; // tree entities add treeParentErrors()
    if (!loopar.installing && tree.treeParentErrors) errors.push(...await tree.treeParentErrors());

    errors.length > 0 && loopar.throw(errors.join('<br/>'));
  }

  async validateLinkDocuments() {
    const errors = [];
    const valueOf = (name) => this.#fields[name]?.formattedValue;

    for (const field of Object.values(this.#fields)) {
      const raw = field.formattedValue;
      if (raw === undefined || raw === null || raw === "") continue;
      const isList = [SELECT, RADIO_GROUP].includes(field.element);
      if (!isList && field.element !== CONNECTION) continue;
      if (typeof field.options !== 'string' || !field.options.trim()) {
        if (field.element === CONNECTION) errors.push(`The field ${field.name} does not have a valid document configured, please check the document metadata or contact an Administrator.`);
        continue;
      }

      const values = loopar.utils.trueValue(field.multiple) ? multipleValues(raw) : [raw];
      const parentValue = field.parent ? valueOf(field.parent) : undefined;

      if (isList) {
        const allowed = new Set(optionsForParent(parseOptionLines(field.options), parentValue, !!field.parent).map(o => String(o.value)));
        for (const value of values) {
          if (!allowed.has(String(value))) {
            errors.push(`The value ${value} for ${field.name} can only be one of the list of options`);
          }
        }
        continue;
      }

      const entity = field.options.split(/\r?\n/)[0].trim();
      if (!loopar.getRef(entity)) {
        errors.push(`The field ${field.name} does not have a valid document configured, please check the document metadata or contact an Administrator.`);
        continue;
      }
      // Asked to the linked model: a virtual entity has no table to count.
      const linked = await loopar.newDocument(entity);
      const targetRef = loopar.getRef(entity);
      const filterField = field.parent
        ? inferParentFilter({ target: entity, source: this.__ENTITY__.name, parent: field.parent, parentFilter: field.parent_filter })
        : null;
      for (const value of values) {
        // A virtual entity answers for the cascade itself (no table to read).
        if (!await linked.linkExists(value, { filterField, parentValue, filters: parseFilters(field.filters) })) {
          errors.push(`The value ${value} for ${field.name} does not exist in ${entity} Entity`);
        } else if (filterField && !targetRef?.is_virtual && linked.fields?.[filterField]) {
          const owner = await loopar.db.getValue(entity, filterField, value);
          if (String(owner ?? "") !== String(parentValue ?? "")) {
            errors.push(`The value ${value} for ${field.name} does not belong to the selected ${field.parent}`);
          }
        }
      }
    }

    return errors;
  }

  async delete(options?: { sofDelete?: boolean; force?: boolean } | null): Promise<any> {
    const { sofDelete, force } = options || {};

    // References are checked by the ORM (referential-integrity.js) inside the
    // transaction, with the row locked. `force` (uninstalling an app) skips them.
    const run = () => loopar.db.withTransaction(async () => {
      // 1:1 extensions of this record (core/document/entity-extensions.ts) go with it.
      await deleteExtensionRows(this, { sofDelete, force });
      await this.deleteChildRecords();
      await loopar.db.deleteRow(this.__ENTITY__.name, this.__DOCUMENT_NAME__, sofDelete);
    });
    await (force ? withoutReferenceChecks(run) : run());
    console.log(["Deleting", this.__ENTITY__.name, this.name]);

    // Deleted for good (not a restorable soft delete): its private files go too.
    if (this.#fileFields().some(f => isTrue(f.data.private))
      && !await loopar.db.qx()(this.__ENTITY__.name).where({ name: this.__DOCUMENT_NAME__ }).first()) {
      await purgePrivateFiles(this.__ENTITY__.name, this.__DOCUMENT_NAME__);
    }

    await this.trigger('afterDelete', this);
  }

  async __meta__(withData = true): Promise<Record<string, any>> {
    const entity = this.__ENTITY__;
    const __DATA__ = this.__IS_NEW__ ? {} : await this.values();

    {
      const updateValue = async (structure) => {
        return Promise.all(structure.map(async (el) => {
          const data = el.data;
          const val = __DATA__[data.name];
      
          // value_descriptive needs saved data; child-table meta does not —
          // a new record still has to render its form_table columns.
          if (!this.__IS_NEW__ && el.element === SELECT && !loopar.utils.trueValue(data.multiple)) {
            const option = parseOptionLines(data.options).find(opt => opt.value === val);
            if (option) {
              el.data.value_descriptive = option.label;
            } else {
              // const db = loopar.db;
              // if (await db.hasEntity(null, data.options) && await db.count(data.options, data.value) > 0) {
              //   const doc = await loopar.getDocument(data.options, data.value);
              //   el.data.value_descriptive = await doc.getValueDescriptive();
              // }
            }
          }
          if(el.element === FORM_TABLE) {
            const ref = loopar.getRef(data.options);
            if (ref) el.__META__ = {
              Entity: {
                doc_structure: JSON.stringify(translateStructure(fileManage.getStructure(ref))),
              }
            }
          }
      
          el.elements = await updateValue(el.elements || []);
          // Interface text in the request's language (children already done).
          translateStructure([{ ...el, elements: null }]);
          return el;
        }));
      };
  
      const updateDocStructure = async () => {
        entity.doc_structure = JSON.stringify(await updateValue(
          loopar.utils.JSONparse(entity.doc_structure, [])
        ));
      };

      await updateDocStructure();
    }

    const __ENTITY__ = entity;
    delete __ENTITY__.__REF__;

    // History flags come from the registry ref so forms can auto-mount the timeline.
    const __REF__: Partial<EntityRef> = loopar.getRef(__ENTITY__.name) || {};
    const workflow = __ENTITY__.is_single ? null : await workflowFor(__ENTITY__.name);
    if (workflow) {
      // The state changes through transitions only: show its field read-only.
      const pin = (nodes = []) => nodes.map(el => ({
        ...el,
        ...(el.data?.name === workflow.field ? { data: { ...el.data, readonly: 1 } } : {}),
        ...(el.elements ? { elements: pin(el.elements) } : {}),
      }));
      __ENTITY__.doc_structure = JSON.stringify(pin(loopar.utils.JSONparse(__ENTITY__.doc_structure, [])));
    }

    // Submittable records: a submitted one shows only its "Editable after
    // submit" fields editable, a cancelled one nothing (the ORM enforces it).
    const lifecycle = !__ENTITY__.is_single && isSubmittable(__ENTITY__.name)
      ? await describeLifecycle(this, { workflow })
      : null;
    let lockedRecord = false;
    if (lifecycle) {
      const locked = new Set(lockedFieldNames(__ENTITY__.name, lifecycle.status) || []);
      if (locked.size) {
        const writable = Object.keys(__REF__.__FIELD_META__ || {});
        lockedRecord = writable.every((name) => locked.has(name));
        const pin = (nodes = []) => nodes.map(el => ({
          ...el,
          ...(locked.has(el.data?.name) ? { data: { ...el.data, readonly: 1 } } : {}),
          ...(el.elements ? { elements: pin(el.elements) } : {}),
        }));
        __ENTITY__.doc_structure = JSON.stringify(pin(loopar.utils.JSONparse(__ENTITY__.doc_structure, [])));
      }
    }

    // Field write policy: fields this actor can't write render read-only
    // (protected ones with the verified "Change" flow). A form (Form Builder)
    // edits an existing record even without a name — it is never "new".
    {
      const isForm = __REF__.__ENTITY__ === 'Form Builder';
      __ENTITY__.doc_structure = JSON.stringify(await lockStructure(
        __ENTITY__.name,
        loopar.utils.JSONparse(__ENTITY__.doc_structure, []),
        { isNew: this.__IS_NEW__ && !isForm && !__ENTITY__.is_single }
      ));
    }

    return {
      name: this.__DOCUMENT_NAME__,
      isNew: this.__IS_NEW__,
      // The name comes from the naming series on save: the form must not require it.
      nameFromSeries: this.#usesNamingSeries,
      Entity: {
        id: __ENTITY__.id,
        name: __ENTITY__.name,
        module: __ENTITY__.module,
        // What it is a record of ("Entity", "Form Builder"…): where its definition is edited.
        built_with: __REF__.__ENTITY__ || 'Entity',
        title_fields: __ENTITY__.title_fields,
        // View a list opens in until the user picks another (List, Grid, Kanban, Calendar).
        ...(__ENTITY__.default_list_view ? { default_list_view: __ENTITY__.default_list_view } : {}),
        doc_structure: __ENTITY__.doc_structure,
        ...((this as Record<string, any>).is_builder ? {is_builder: true} : {}),
        // Its records are app source (entities, pages, forms…): files, with their code.
        ...(isSourceDocument(__ENTITY__.name) ? { is_source: true } : {}),
        is_single: __ENTITY__.is_single,
        enable_history: loopar.utils.trueToBinary(__REF__.enable_history),
        enable_comments: loopar.utils.trueToBinary(__REF__.enable_comments),
        require_login_to_comment: loopar.utils.trueToBinary(__REF__.require_login_to_comment),
        // Same source the server enforces (AuthController): no New / Edit / Save.
        // App source in production (source-lock.js) shows the same way.
        read_only: (loopar.utils.trueToBinary(__REF__.read_only) || isSourceLocked(__ENTITY__.name) || lockedRecord) ? 1 : 0,
        ...(lifecycle ? { is_submittable: 1 } : {}),
      },
      ...(withData || 1==1 ? { data: { ...await this.rawValues(), ...this.versionStamp() } } : {}),
      ...(workflow
        ? { workflow: await this.#workflowWithLifecycle(workflow, lifecycle) }
        : (lifecycle ? { workflow: lifecycle } : await this.#borrowedWorkflow())),
      spacing: this.__SPACING__
    }
  }

  /** A record without a workflow of its own may show another record's (linked-records.ts). */
  async #borrowedWorkflow() {
    if (this.__IS_NEW__ || typeof (this as any).workflowSource !== 'function') return {};
    const { borrowedWorkflow } = await import('./linked-records.ts');
    const workflow = await borrowedWorkflow(this);
    return workflow ? { workflow } : {};
  }

  /** The workflow bar of a submittable record with a workflow: its lifecycle status and Amend. */
  async #workflowWithLifecycle(workflow, lifecycle) {
    const described = await describeWorkflow(this, workflow);
    if (!lifecycle) return described;
    return {
      ...described,
      lifecycle: lifecycle.status,
      // A locked record runs transitions, not its own Submit/Cancel.
      transitions: [...(lifecycle.status === LIFECYCLE.CANCELLED ? [] : described.transitions), ...lifecycle.transitions],
    };
  }

  /** Submittable entities (document-lifecycle.js): Draft → Submitted. `options` reach beforeSubmit/afterSubmit. */
  async submit(options = {}) { return await submitDocument(this, options); }

  /** Submittable entities: Submitted → Cancelled. `options` (e.g. `{ reason }`) reach beforeCancel/afterCancel. */
  async cancel(options = {}) { return await cancelDocument(this, options); }

  /** Submittable entities: a cancelled record → a new Draft copy. */
  async amend(options = {}) { return await amendDocument(this, options); }

  async values(raw=false) {
    await this.#fillVirtualFields();
    const value = async (field) => {
      if (field.element === DESIGNER) {
        return field.value ? JSON.stringify(await parseDocStructure(field.value, false, this.name, {}, this.__APP__)) : "[]";
      } else if (field.element === FORM_TABLE || field.element == REVIEW) {
        return await this.getChildRawValues(field.options);
      }
      
      /*else if (field.element === SELECT) {
        if (field.options && typeof field.options === 'string') {
          const options = (field.options || "").split("\n");

          if (options.length === 1) {
            const value = await loopar.db.getValue(field.options, "name", field.value);
            return JSON.stringify({ option: field.value, title: value });
          }
        }

        return JSON.stringify({ option: field.value, value: field.value });
      }*/
      else if (field.element === PASSWORD) {
        return raw ? field.value : (field.value && field.value.length > 0 ? this.protectedPassword : "");
      } else if(isMarkdownContent(field.element)){
        return field.value;
      } else {
        return field.stringifyValue();
      }
    }

    return Object.values(this.#fields).reduce(async (acc, cur) => {
      return { ...await acc, [cur.name]: await value(cur) }
    }, {});
  }

  /**
   * Hash-mode password fields are hashed here (async) right before persisting;
   * encrypt-mode ones are encrypted synchronously in DynamicField.stringifyValue.
   * Masked (untouched), empty and already-hashed values are left alone, so a
   * stored hash loaded back into the document is never hashed twice.
   */
  async #hashSecrets() {
    for (const field of Object.values(this.#fields)) {
      if (field.element !== PASSWORD || field.secretMode !== 'hash') continue;
      const value = field.value;
      if (!value || value === this.protectedPassword || isHashedSecret(value)) continue;
      field.value = await loopar.hash(String(value));
    }
  }

  async rawValues() {
    await this.#fillVirtualFields();
    const value = async (field) => {
      if (field.element === DESIGNER) {
        const fieldValue = loopar.utils.JSONparse(field.value, field.value)
        // The form view renders from rawValues (not parseDocStructure), so
        // cookie indexes must be injected here or SSR/hydration mismatch.
        return field.value ? JSON.stringify(
          injectCookieIndexes(fieldValue.filter(field => (field.data || []).name !== ID))
        ) : "[]";
      } else if (field.element === FORM_TABLE) {
        return await this.getChildRawValues(field.options);
      } else if (field.element === PASSWORD) {
        return field.value && field.value.length > 0 ? this.protectedPassword : "";
      } else {
        return field.stringifyValue();
      }
    }
    return Object.values(this.#fields).reduce(async (acc, cur) => {
      return { ...await acc, [cur.name]: await value(cur) }
    }, {});
  }

  /**
   * Recomputes the formula fields (`data.formula`). Child rows sent with the
   * request are recomputed with their entity's formulas first, so parent
   * aggregates (`sum(lines.line_total)`) read the final row values; tables
   * not sent read their stored rows.
   */
  async #applyFormulas() {
    const ref: Partial<EntityRef> = this.__ENTITY__.__REF__ || loopar.getRef(this.__ENTITY__.name) || {};
    const formulas = ref.__FORMULAS__ || {};
    const tables = {};

    for (const name of ref.__FORM_TABLE_FIELDS__ || []) {
      const field = this.#fields[name];
      if (!field) continue;

      const sent = field.value;
      const hasRows = Array.isArray(sent) || (typeof sent === "string" && sent.trim().startsWith("["));
      let rows = hasRows ? tableRows(sent) : null;

      const childRef: Partial<EntityRef> = loopar.getRef(field.options) || {};
      const rowFormulas = childRef.__FORMULAS__ || {};
      if (rows && Object.keys(rowFormulas).length) {
        const refsOf = await formulaRefValues(field.options, rowFormulas, rows);
        const ifEmpty = childRef.__FETCH_IF_EMPTY__ || [];
        rows = rows.map(row => ({ ...row, ...computeFormulas(formulasToApply(rowFormulas, ifEmpty, row), { ...row, ...refsOf(row) }) }));
        field.value = rows;
      }

      tables[name] = rows ?? (this.__IS_NEW__ ? [] : await this.getChildRawValues(field.options));
    }

    if (!Object.keys(formulas).length) return;

    const scope = { ...tables };
    for (const field of Object.values(this.#fields)) {
      if (field.element !== FORM_TABLE) scope[field.name] = field.value;
    }

    // A `fetch_if_empty` field someone filled keeps its value.
    const applying = formulasToApply(formulas, ref.__FETCH_IF_EMPTY__ || [], scope);

    // Fields of linked records (`link.field`), read now: a stored formula keeps them as they were.
    const refsOf = await formulaRefValues(this.__ENTITY__.name, applying, [scope]);
    for (const [name, value] of Object.entries(computeFormulas(applying, { ...scope, ...refsOf(scope) }))) {
      if (this.#fields[name]) this.#fields[name].value = value;
    }
  }

  /**
   * Every row of a child table, with every column, in insertion order. Server
   * code reads, edits and saves these rows back, so nothing may be left out
   * (no list columns, pages or owner scope: a child row belongs to its parent).
   */
  async getChildRawValues(field) {
    const parentId = await this.__ID__();
    // knex drops `undefined`/unbound keys from where(): never query without a parent.
    if (parentId == null) return [];
    return await orderChildRows(loopar.db.qx()(field)
      .select("*")
      .where({ parent_id: parentId, parent_document: this.__ENTITY__.name }));
  }

  stringifyValues(toSave = false) {
    const virtuals = this.virtualFieldMap();
    return Object.values(this.#fields)
      .filter(field => field.element !== FORM_TABLE)
      // Virtual fields are never stored.
      .filter(field => !(field.name in virtuals))
      .filter(field => (field.element === PASSWORD ? field.value != this.protectedPassword : true))
      .reduce((acc, cur) => ({ ...acc, [cur.name]: cur.stringifyValue(toSave) }), this.#childPosition());
  }

  /** A child row's place in its parent's table (not a field of its own). */
  #childPosition() {
    const position = this.__ENTITY__?.is_child ? this.__DATA__?.[CHILD_POSITION_COLUMN] : null;
    return position === null || position === undefined ? {} : { [CHILD_POSITION_COLUMN]: position };
  }

  valuesToSetDataBase(toSave = false) {
    const virtuals = this.virtualFieldMap();
    return Object.values(this.#fields).filter(field => {
      // Virtual fields are never stored.
      if (field.element === FORM_TABLE || field.name in virtuals) return false;

      if (field.element === PASSWORD) {
        return field.value !== this.protectedPassword;
      }

      return true;
    }).reduce((acc, cur) => ({ ...acc, [cur.name]: cur.stringifyValue(toSave) }), this.#childPosition());
  }

  get childValuesReq() {
    return Object.values(this.#fields)
      .filter(field => field.name !== ID && field.element === FORM_TABLE)
      .reduce((acc, cur) => ({ ...acc, [cur.options]: cur.value }), {});
  }

  get formattedValues() {
    return Object.values(this.#fields)
      //.filter(field => field.name !== ID)
      .reduce((acc, cur) => ({ ...acc, [cur.name]: cur.formattedValue }), {});
  }
}