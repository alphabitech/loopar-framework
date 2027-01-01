import { BaseDocument, fileManage, loopar, Helpers, pruneDocStructure, namingSeriesError, isVirtualField, virtualFormulaIssue, formulaRefIssues } from "loopar";
import { pluralize } from "inflection";
import fs from "node:fs";
import { readDefinition, writeDefinition } from "loopar/core/global/definition-file";
import { markDefinitionApplied } from "loopar/core/document/definition-sync";
import { createMigration, runMigrations, renamedFields, appliedMigrations } from "loopar/core/document/app-migrations";
import { syncForeignKeys } from "loopar/core/document/foreign-keys";
import { renameFieldInEntityRecord, renameFieldInFiles, fieldCodeUsages } from "loopar/core/document/field-rename";
import type definition from './entity.def.ts';

export default interface Entity extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Entity> {} }

export default class Entity extends BaseDocument {
  declare is_audited?: boolean;
  /** Shown after save (data migration created, …). */
  declare saveNotice?: string;
  get is_builder() {return true};

  constructor(props) {
    super(props);
  }

  /**
   * Scope files saved through an Entity to its owning app (overrides
   * `CoreDocument.getFileScopeApp()` which returns null / site).
   *
   * Anything saved through an `Entity` subclass (page builders,
   * designed forms, custom entities…) is design-time content that
   * belongs to an app and must travel with its code/installer.
   * `CoreDocument`'s default (site-scoped) is for runtime attachments.
   *
   * Resolved fresh from `module` via `targetApp()` so a just-edited
   * module field routes the asset to the right app.
   */
  async getFileScopeApp() {
    return await this.targetApp();
  }

  entityIsSingle() {
    return (["Page", "Form", "Report", "View", "Controller", "Print Format", "Dashboard"].includes(this.getEntityType()) || this.is_single) ? 1 : 0;
  }

  validateEntityName() {
    const entityName = this.name;

    if (entityName.length < 3) {
      loopar.throw('Entity name must be at least 3 characters long.');
    }

    if (entityName.length > 64) {
      loopar.throw('Entity name must be at most 64 characters long.');
    }

    if (!/^[a-zA-Z0-9 ]+$/.test(entityName)) {
      loopar.throw('Entity name must contain only letters, numbers and spaces.');
    }

    if (/^[0-9]/.test(entityName)) {
      loopar.throw('Entity name must not start with a number.');
    }

    if (!/^[A-Z]/.test(entityName)) {
      loopar.throw('Entity name must start with an uppercase letter (PascalCase convention).');
    }

    const words = entityName.split(' ');
    for (const word of words) {
      if (!/^[A-Z][a-zA-Z0-9]*$/.test(word)) {
        loopar.throw('Each word in Entity name must start with uppercase letter.');
      }
    }
  }

  validateNamingSeries() {
    if (!this.naming_series) return;
    if (this.entityIsSingle()) loopar.throw("A single entity has no records to number: remove its naming series.");
    const error = namingSeriesError(this.naming_series);
    error && loopar.throw(error);
  }

  validateUniqueEntityName() {
    if (!loopar.installing && this.__IS_NEW__) {
      const ref = loopar.getRef(this.name);
      
      if (ref) {
        loopar.throw(
          `An entity with a similar name already exists: "${ref.__NAME__}" ` +
          `(${ref.__ENTITY__} in app "${ref.__APP__}"). ` +
          `Names like "${this.name}", "${ref.__NAME__}", and similar variations are considered duplicates.`
        );
      }
    }
  }

  async validateAppName() {
    const appName = await this.targetApp();
    if (!appName) {
      loopar.throw(`Module ${this.module} has not associated app name`);
    }
  }

  async save(options?) {
    this.is_single = this.entityIsSingle();
    this.is_static = 0;

    const args = options || {};
    const validate = args.validate !== false;

    await this.normalizeFields();

    if (validate) {
      this.validateFields();
      this.validateEntityName();
      this.validateNamingSeries();
      await this.validateAppName();
      this.validateUniqueEntityName();

      if (!loopar.installing) {
        await this.validateStructuralFlags();
        await this.validateAppVersion();
        await this.validateLinkedDocument(CONNECTION);
        await this.validateLinkedDocument(FORM_TABLE);
      }
    }

    // A field renamed in the designer: its values would stay in the old
    // column. A data migration moves them, here now and on every tenant at
    // its next update (core/document/app-migrations.ts).
    const migration = await this.#renameMigration();

    const write = async () => {
      if (this.isDBEntity()) {
        await loopar.db.makeTable(this.name, this.doc_structure, {
          entityMeta: {
            name: this.name,
            is_static: this.is_static,
            is_child: this.is_child,
            is_single: this.is_single,
            is_audited: this.is_audited,
          },
        });
      }

      args.save != false && await super.save(options || {});
    };

    if (!loopar.installing) {
      // The table change, the entity record and its data migration, together or not at all.
      try {
        await loopar.db.withTransaction(write);
      } catch (e) {
        // Not saved: the migration it would have shipped goes too, and the
        // other entities' files get their references back.
        if (migration) {
          fs.rmSync(migration.file, { force: true });
          for (const f of [...migration.files].reverse()) fs.writeFileSync(f.path, f.original);
        }
        throw e;
      }
      await this.__build__();
      if (migration) {
        // After the build: the refs now say which columns the entity still
        // declares, so the renamed ones' old columns can go.
        const what = `${migration.app}/migrations/${migration.name} (${migration.renames.map((r) => `${r.from} → ${r.to}`).join(", ")})`;
        try {
          await runMigrations(migration.app, { only: [migration.name] });
          await syncForeignKeys(loopar.db);
          const notes = [`Data migration ${what} created and applied here: it renames the column and what names the field on every site at its next update.`];
          if (migration.files.length) notes.push(`References updated in ${migration.files.length} other file(s): ${migration.files.slice(0, 5).map((f) => f.file).join(", ")}${migration.files.length > 5 ? "…" : ""}.`);
          if (migration.usages.length) notes.push(`Check the code that may name "${migration.renames.map((r) => r.from).join('", "')}": ${migration.usages.slice(0, 5).join(", ")}${migration.usages.length > 5 ? ` and ${migration.usages.length - 5} more` : ""}.`);
          this.saveNotice = notes.join(" ");
        } catch (e) {
          console.error(`[entity] data migration ${what} failed:`, e?.message || e);
          this.saveNotice = `Data migration ${what} created, but applying it here failed (${e?.message || e}): it stays pending and runs again with the app's next Update.`;
        }
      }
    } else {
      await write();
      await this.makeViews();
    }
  }

  /**
   * The data migration a save needs (renamed fields of a table entity), as a
   * new file of the entity's app — or null. Only in the designer: an install
   * replays the migrations the app already ships.
   */
  async #renameMigration() {
    if (loopar.installing || this.__IS_NEW__ || !this.isDBEntity() || this.entityIsSingle()) return null;
    const stored = await loopar.db.getValue(this.__ENTITY__?.name || "Entity", "doc_structure", this.name, { ifNotFound: null });
    const parse = (v) => (typeof v === "string" ? loopar.utils.JSONparse(v, []) : v) || [];
    const hasColumn = (el) => fieldIsWritable(el) && el.element !== FORM_TABLE && !isVirtualField(el.data || {});
    const renames = renamedFields(parse(stored), parse(this.doc_structure), hasColumn);
    if (!renames.length) return null;

    const app = await this.targetApp();
    if (!app) return null;
    // The record table exists before the save's transaction opens (creating
    // it inside would commit that transaction on MySQL).
    await appliedMigrations(app);
    // What names the field moves with it: in this entity now (it is saved
    // with them), in the other entities' files here, and in every tenant's
    // database through the migration.
    const files = [];
    const usages = [];
    for (const r of renames) {
      const ref = { entity: this.name, from: r.from, to: r.to };
      renameFieldInEntityRecord(this, ref);
      files.push(...renameFieldInFiles(ref));
      usages.push(...fieldCodeUsages(ref));
    }

    const q = (v) => JSON.stringify(v);
    const created = createMigration(app, {
      description: `${this.name}: ${renames.map((r) => `${r.from} → ${r.to}`).join(", ")}`,
      body: renames.flatMap((r) => [
        `await migrate.renameColumn(${q(this.name)}, ${q(r.from)}, ${q(r.to)});`,
        `await migrate.renameFieldReferences(${q(this.name)}, ${q(r.from)}, ${q(r.to)});`,
      ]).join("\n"),
    });
    return { ...created, renames, files, usages: [...new Set(usages)] };
  }

  async initialize() {
    this.is_single = this.entityIsSingle();
    this.is_static = 0;
   
    await this.normalizeFields();
    await loopar.db.makeTable("Entity", this.doc_structure, {
      entityMeta: { name: "Entity", is_static: 0, is_child: 0, is_single: 0 },
    });
  }

  clientFieldsList(fields = this.doc_structure) {
    return loopar.utils.fieldList(fields);
  }

  writableFieldsList({ includeFormTable = false }: Record<string, any> = {}) {
    return this.clientFieldsList().filter(field => fieldIsWritable(field) && (includeFormTable || field.element !== FORM_TABLE));
  }

  getSpecialMetaFields() {
    return {
      namedContainer: {
        element: ROW,
        data: {
          name: 'name_and_status_container',
        },
        elements: []
      },
      elementsNamed: [
        {
          element: INPUT,
          data: {
            name: 'name',
            label: 'Name',
            required: 1,
            in_list_view: 1,
            set_only_time: 1,
            unique: 1,
            searchable: 1
          }
        }
      ]
    };
  }

  insertField(field, targetField, position = 'after') {
    const fields = this.doc_structure;

    const insertField = (fields, field, targetField, position = 'after') => {
      for (let i = 0; i < fields.length; i++) {
        if (fields[i].data.name === targetField) {
          if (position === 'after') {
            fields.splice(i + 1, 0, field);
          } else if (position === 'before') {
            fields.splice(i, 0, field);
          }
          return;
        } else if (fields[i].elements && fields[i].elements.length > 0) {
          insertField(fields[i].elements, field, targetField, position);
        }
      }
    }

    insertField(fields, field, targetField, position);
  }

  getEntityType(){
    return this.__ENTITY__.build || this.__ENTITY__.name || "Entity";
  }

  isDBEntity(){
    // "Contact Form": record-holding entities generated by the Contact Form
    // Builder — they need a real table (makeTable + meta-field injection)
    // exactly like plain Entities. Omitting a build type here means its
    // documents get a ref + json but a column-less shell table, which bricks
    // the boot field test ("no such column").
    return ["Entity", "Builder", "Contact Form"].includes(this.getEntityType()) && !this.entityIsSingle() && this.is_virtual != 1;
  }

  /**
   * Walk doc_structure recursively and call `visitor(field)` on every node.
   * Mutates `field` in place when the visitor mutates. Returns nothing.
   */
  #walkDocStructure(visitor, fields = this.doc_structure) {
    if (!Array.isArray(fields)) return;
    for (const field of fields) {
      visitor(field);
      if (Array.isArray(field?.elements) && field.elements.length > 0) {
        this.#walkDocStructure(visitor, field.elements);
      }
    }
  }

  /**
   * Locate a field by `data.name` anywhere in the doc_structure tree.
   * Returns the first match or undefined.
   */
  #getField(fieldName) {
    let found;
    this.#walkDocStructure(f => { if (!found && f?.data?.name === fieldName) found = f; });
    return found;
  }

  /**
   * `defaults`: data keys that only apply when the field is inserted; on an
   * existing field the developer's value stays (e.g. `in_list_view`).
   */
  #updateOrInsertField({ field, position = null, target = null, defaults = [] }) {
    const fields = this.doc_structure || [];
    let foundField  = false;
    let targetFound = fields;

    const searchAndInsert = (items) => {
      for (const f of items) {
        if (target && f?.data?.name === target) {
          targetFound = f.elements ?? null;
        }
        if (field.data.name === f?.data?.name) {
          foundField = true;
          Object.assign(f.data, Object.fromEntries(Object.entries(field.data).filter(([key]) => !defaults.includes(key))));
        } else if (Array.isArray(f?.elements) && f.elements.length > 0) {
          searchAndInsert(f.elements);
        }
      }
    };
    searchAndInsert(fields);

    if (!foundField) {
      if (position === 'before') targetFound.unshift(field);
      else                       targetFound.push(field);
    }
    this.doc_structure = fields;
  }

  #removeField(fieldName) {
    const removeFrom = (fields) => {
      for (let i = fields.length - 1; i >= 0; i--) {
        const f = fields[i];
        if (f?.data?.name === fieldName) {
          fields.splice(i, 1);
        } else if (Array.isArray(f?.elements) && f.elements.length > 0) {
          removeFrom(f.elements);
        }
      }
    };
    removeFrom(this.doc_structure);
  }

  async #normalizeFieldData(field) {
    const NULL_VALUES = [null, undefined, "", "null", "undefined", 0, "0"];
    const updated = {};

    for (const [key, value] of Object.entries(field.data || {})) {
      if (key === "name" && NULL_VALUES.includes(value)) {
        updated[key] = Helpers.randomString(12);
      } else {
        updated[key] = value;
      }

      if (this.__IS_NEW__ && key === "required" && field.data.required) {
        updated[key] = 1;
      }

      if (
        (key === "background_color" || key === "color_overlay") &&
        JSON.stringify(value) === '{"color":"#000000","alpha":0.5}'
      ) {
        delete updated[key];
      }
    }
    return updated;
  }

  /** Recursively apply #normalizeFieldData to every field in the subtree. */
  async #normalizeElements(elements = []) {
    for (const field of elements) {
      field.data = await this.#normalizeFieldData(field);
      if (Array.isArray(field?.elements) && field.elements.length > 0) {
        await this.#normalizeElements(field.elements);
      }
    }
    this.doc_structure = elements;
  }

  /**
   * Inject framework-required meta fields into the doc_structure of a
   * DB-backed entity:
   *   - `name` + `id` inside a synthetic row container (the "named
   *     container") so the form layout has somewhere to mount them.
   *   - `parent_document` + `parent_id` for child entities (FORM_TABLE
   *     rows, where the parent reference is part of the row contract).
   *
   * Skipped during install (the snapshot already contains what it needs)
   * and for non-DB entities (singles, builders without storage).
   */
  #injectMetaFields() {
    if (!this.isDBEntity()) return;

    const special = this.getSpecialMetaFields();
    const containerName = special.namedContainer.data.name;

    this.#updateOrInsertField({ field: special.namedContainer, position: 'before' });
    for (const field of special.elementsNamed) {
      // How `name` shows in lists and searches is the developer's choice; only
      // its contract (required, unique, type) is enforced on every save.
      this.#updateOrInsertField({ field, position: 'after', target: containerName, defaults: ['label', 'in_list_view', 'searchable'] });
    }

    const container = this.#getField(containerName);
    if (container && (!container.elements || container.elements.length === 0)) {
      this.#removeField(containerName);
    }

    // Other languages live in a hidden `translations` field (see
    // global/i18n-content.ts), edited from:
    //   - a designer field (a layout): the designer's "Translations" tab and
    //     the element editor's "Languages";
    //   - translatable fields: the translate icon next to each label and the
    //     form header's "Translations" button.
    let translatable = false, designer = false;
    this.#walkDocStructure(f => {
      if ([1, "1", true, "true"].includes(f?.data?.translatable)) translatable = true;
      if (f?.element === "designer") designer = true;
    });
    if ((translatable || designer) && !this.#getField("translations")) {
      this.#updateOrInsertField({
        field: { element: "textarea", data: { name: "translations", label: "Translations", hidden: 1 } },
      });
    }

    if (this.is_child) {
      this.#updateOrInsertField({
        field: {
          element: INPUT,
          data: { name: "parent_document", label: "Parent Entity", hidden: 1 }
        },
        position: 'before',
      });
      this.#updateOrInsertField({
        field: {
          element: INPUT,
          data: { name: "parent_id", label: "Parent ID", format: "int", hidden: 1 }
        },
        position: 'before',
      });
    }
  }

  async normalizeFields() {
    this.#injectMetaFields();
    await this.#normalizeElements(this.doc_structure);
    this.doc_structure = pruneDocStructure(this.doc_structure);
  }

  async delete(options?) {
    const ref = loopar.getRef(this.name);

    if (ref && ref.__APP__ === 'loopar' && ref.__TYPE__ == "Entity") {
      loopar.throw(`You can not delete Entity:${this.name}, it is a core Entity.`);
      return;
    }

    await super.delete(options);

    if (!loopar.installing) {
      await this.makeJSON();
    }
  }

  validateFieldName(name) {
    if (!name) return;
    const errMessage = `Field name <strong>"${name}"</strong> is not valid. <br/>`;
    
    if (name.length < 2 && name !== 'id') {
      loopar.throw(`${errMessage}Field name must be at least 2 characters long.`);
    }
  
    if (name.length > 64) {
      loopar.throw(`${errMessage}Field name must be at most 64 characters long.`);
    }
  
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
      loopar.throw(`${errMessage}Field name must start with a letter or underscore, and contain only letters, numbers and underscores.`);
    }
  }

  validateFields() {
    const fields = this.clientFieldsList();

    for (const field of fields) {
      if(!fieldIsWritable(field)) continue;
      this.validateFieldName(field.data.name);

      // A virtual formula is evaluated on every read, over the record's own fields.
      const formula = String(field.data?.formula ?? "").trim();
      if (formula && isVirtualField(field.data)) {
        const issue = virtualFormulaIssue(formula);
        if (issue) loopar.throw(`Field ${field.data.name}: ${issue}.`);
      }
      // "Fetch if empty" fills a stored, editable field: nothing to fill on a virtual one.
      if (loopar.utils.trueValue(field.data?.fetch_if_empty) && (!formula || isVirtualField(field.data))) {
        loopar.throw(`Field ${field.data.name}: "Fetch if empty" needs a formula and a stored (not virtual) field.`);
      }
    }

    // References to linked records (`link.field`) in formulas.
    const refIssues = formulaRefIssues(fields.filter(field => fieldIsWritable(field)), { installing: loopar.installing });
    if (refIssues.length) loopar.throw(refIssues.join('<br/>'));

    const duplicates = fields.map(field => field.data.name).filter((value, index, self) => value && self.indexOf(value) !== index);

    if (duplicates.length) {
      loopar.throw(`Duplicate field names:<br/> ${duplicates.join(', ')}`);
    }
  }

  /**
   * is_child, is_single and is_virtual decide where an entity's data lives
   * (child rows under a parent, its row of Single, or no table at all).
   * They can only be combined coherently, and only changed while the data
   * that would be stranded by the change does not exist.
   */
  async validateStructuralFlags() {
    const flag = (v) => (v === 1 || v === true || v === "1") ? 1 : 0;
    const next = {
      is_child: flag(this.is_child),
      is_single: flag(this.entityIsSingle()),
      is_virtual: flag(this.is_virtual),
      is_storage: flag(this.is_storage),
    };

    if (next.is_child && next.is_single) loopar.throw("A child entity can not be single.");
    if (next.is_child && next.is_virtual) loopar.throw("A child entity can not be virtual: its rows are stored in its own table.");
    if (flag(this.is_submittable) && (next.is_child || next.is_single || next.is_virtual || flag(this.is_static) || this.is_audited === false)) {
      loopar.throw("Only a regular entity can be submittable: not child, single, virtual, static nor without audit columns (its child tables follow the parent's lock).");
    }

    if (next.is_storage) {
      if (next.is_child || next.is_single || next.is_virtual || flag(this.is_builder) || flag(this.is_submittable) || this.extends_entity) {
        loopar.throw("A storage entity is only a table: it can't be child, single, virtual, a builder, submittable nor extend another.");
      }
      const key = (v) => loopar.utils.toEntityKey(String(v || ""));
      const linked = Object.values(loopar.getRefs() || {}).flatMap((ref) => Object.entries(ref.__FIELD_META__ || {})
        .filter(([, meta]) => [CONNECTION, FORM_TABLE].includes(meta.element) && meta.options && key(meta.options) === key(this.name))
        .map(([field]) => `${ref.__NAME__} (${field})`));
      if (linked.length) loopar.throw(`${this.name} is linked from ${linked.join(", ")}: nobody can pick a record of a storage entity.`);
    }

    if (this.__IS_NEW__) return;

    // Refs are built from the saved records: they hold the current flags.
    const ref = loopar.getRef(this.name);
    if (!ref) return;

    const prev = {
      is_child: flag(ref.is_child),
      is_single: flag(ref.is_single),
      is_virtual: flag(ref.is_virtual),
    };

    const tableHasRows = async () => {
      if (!(await loopar.db.hasTable(this.name))) return false;
      return !!(await loopar.db.qx()(this.name).first("id"));
    };

    const changed = (key) => prev[key] !== next[key];
    const errors = [];

    if (changed("is_child")) {
      if (next.is_child) {
        if (!prev.is_single && !prev.is_virtual && await tableHasRows()) {
          errors.push(`${this.name} already has records without a parent document: it can only become a child entity while it is empty.`);
        }
      } else {
        const parents = await this.formTableParents();
        if (parents.length) {
          errors.push(`${this.name} is used as a child table in ${parents.join(", ")}: remove it from there before making it a regular entity.`);
        }
      }
    }

    if (changed("is_single")) {
      if (next.is_single) {
        if (!prev.is_virtual && await tableHasRows()) {
          errors.push(`${this.name} already has records: it can only become single while its table is empty.`);
        }
      } else if (await loopar.db.count(this.name, {}) > 0) {
        errors.push(`${this.name} already has saved values: it can only stop being single while it has none.`);
      }
    }

    if (changed("is_virtual") && next.is_virtual && !prev.is_single && await tableHasRows()) {
      errors.push(`${this.name} already has records: it can only become virtual while its table is empty.`);
    }

    errors.length && loopar.throw(errors.join("<br/>"));
  }

  /** Entities with a form_table field whose options point to this entity, as "Entity (field)". */
  async formTableParents() {
    const parents = [];
    const target = this.name.toLowerCase();

    // All refs, not only installed apps: a parent may ship in an app that is
    // not installed on this tenant yet.
    for (const ref of Object.values(loopar.getRefs(null, true) ?? {})) {
      if (!ref.__FORM_TABLE_FIELDS__?.length || ref.__NAME__ === this.name) continue;

      const fields = loopar.utils.fieldList(fileManage.getStructure(ref));

      for (const field of fields) {
        if (field.element !== FORM_TABLE) continue;
        const options = String(field.data?.options || "").split("\n")[0].split(":")[0].trim();
        if (options.toLowerCase() === target) parents.push(`${ref.__NAME__} (${field.data.name})`);
      }
    }

    return parents;
  }

  async validateLinkedDocument(type) {
    const errors = [];
    const fields = this.clientFieldsList();
    for (const field of fields) {
      if (field.element === type && field.data.options && typeof field.data.options === "string") {
        const options = (field.data.options || "").split("\n");

        if (options.length === 1 && options[0] !== "") {
          const name = options[0].split(":")[0];
          const ref = loopar.getRef(name);
          if(!ref) continue;

          if (await loopar.db.count(ref.__ENTITY__, name) === 0) {
            errors.push(`${ref.__ENTITY__} ${name} is not a valid Entity for ${field.data.name}, please check the options.`);
          } else if (ref.is_storage) {
            errors.push(`${field.data.name}: ${name} is a storage entity, its records can't be linked.`);
          } else if (type === CONNECTION) {
            // Group and cascade fields must exist in the connected entity.
            // A connection to this same entity reads the fields being saved.
            const own = loopar.utils.toEntityKey(name) === loopar.utils.toEntityKey(this.name);
            const declared = new Set(['name', 'id', ...(own
              ? fields.map(f => f.data?.name).filter(Boolean)
              : Object.keys(ref.__FIELD_META__ || {}))]);
            for (const prop of ['group_by', 'parent_filter']) {
              const value = field.data[prop];
              if (value && !ref.is_virtual && !declared.has(value)) {
                errors.push(`${field.data.name}: ${prop.replace('_', ' ')} "${value}" is not a field of ${name}.`);
              }
            }
            if (field.data.parent && !fields.some(f => f.data?.name === field.data.parent)) {
              errors.push(`${field.data.name}: parent field "${field.data.parent}" is not a field of this entity.`);
            }
          } else if (type === FORM_TABLE) {
            const isSingle = await loopar.db.getValue(ref.__ENTITY__, "is_single", name);
            if (isSingle) {
              errors.push(`Entity ${name} is a single Entity, please use a Entity with multiple records.`);
            }

            const isChild = await loopar.db.getValue(ref.__ENTITY__, "is_child", name);

            if (isChild !== 1) {
              errors.push(`${ref.__ENTITY__} ${name} is not a child Entity, please use a child Entity.`);
            }
          }
        }
      }
    }

    if (errors.length > 0) {
      loopar.throw(errors.join("<br/>"));
    }
  }

  async targetApp() {
    // During the first install of a tenant the Module table is being created
    // and is still empty, so this lookup returns null and downstream callers
    // build paths like `apps/modules/<module>` (missing the app segment) —
    // ENOENT on scandir and the install aborts. Fall back to the app
    // currently being installed so the path stays well-formed. After
    // bootstrap the DB row exists and the fallback is never reached.
    const fromDb = await loopar.db.getValue(
      "Module", "app_name", this.module, { ifNotFound: null }
    );
    return fromDb || loopar.installingApp || null;
  }

  async validateAppVersion() {
    const appName = await this.targetApp();
    if (!appName) return;

    const installerData = fileManage.getConfigFile(
      'installer',
      loopar.makePath('apps', appName)
    );
    const physical = installerData?.App?.version;
    if (!physical) return;

    const installedApp = await loopar.getApp(appName);
    const installed = installedApp?.version;
    if (!installed) return;

    if (this.#compareVersion(physical, installed) > 0) {
      loopar.throw(
        `Cannot modify entities of "${appName}": ` +
        `physical version (${physical}) is ahead of installed (${installed}). ` +
        `Run <a href="/desk/App Manager/list">Update</a> first to sync the database.`
      );
    }
  }

  #compareVersion(a, b) {
    const pa = (a || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
    const pb = (b || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return pa[i] - pb[i];
    }
    return 0;
  }

  async modulePath() {
    const type = this.getEntityType();
    console.log(["Traget App", await this.targetApp()]);
    return loopar.makePath("apps", await this.targetApp(), "modules", this.module, pluralize(type));
  }

  async documentPath() {
    return loopar.makePath(await this.modulePath(), this.name);
  }

  async clientPath() {
    return loopar.makePath(await this.documentPath(), 'client');
  }

  async __build__() {
    await this.makeDocumentStructure();
    await this.makeViews();
    await this.makeJSON();
    !loopar.installing && await loopar.build();
  }

  async makeDocumentStructure() {
    await fileManage.makeFolder(await this.documentPath(), 'client');
  }

  async __meta__(withData = true): Promise<Record<string, any>> {
    const meta = await super.__meta__(withData);
    const spacing = loopar.__installed__ ? await loopar.db.getDoc("App", await this.targetApp(), ["gap", "col_padding"]) : {};

    return {
      ...meta,
      spacing,
    }
  }

  async makeViews() {
    const documentPath = await this.documentPath();

    const type = this.getEntityType();

    // Only a table: nothing opens its rows as documents.
    if (this.is_storage) {
      await fileManage.deleteFile(documentPath, `${this.name}Controller`);
      return;
    }

    /*Entity Model*/
    // Builder-specific bases: documents generated by specialized builders
    // (e.g. Contact Form Builder) inherit their security/validation layer
    // from a dedicated base class instead of the plain BaseDocument.
    const extendDocument = type === "Contact Form" ? "ContactFormBase" : "BaseDocument";

    await fileManage.makeClass(documentPath, this.name, {
      IMPORTS: {
        [extendDocument]: 'loopar',
      },
      EXTENDS: extendDocument,
      FIELDS: this.name,
    });
    /*Entity Model*/

    // Child entities have no controller: their rows are only reachable through
    // the parent document (the router refuses them). Turning an existing
    // entity into a child removes its controller.
    if (this.is_child) {
      await fileManage.deleteFile(documentPath, `${this.name}Controller`);
      return;
    }

    const extendController = type === "Contact Form"
      ? "BaseContactFormController"
      : type === "Print Format"
        ? "PrintFormatController"
        : (["Single", "View", "Page", "Form", "Report", "Dashboard"].includes(type) ? type : "Base") + "Controller";

    await fileManage.makeClass(documentPath, `${this.name}Controller`, {
      IMPORTS: {
        [extendController]: 'loopar',
      },
      EXTENDS: extendController
    });
    /*Entity Controller*/

    // Client views are NOT generated anymore: the document entry renders its
    // default when no `client/<entity>-<kind>.jsx` exists (see
    // packages/loopar/src/loader.jsx). An app adds that file by hand only
    // when the view needs custom logic.
  }

  async makeJSON() {
    const meta = await this.__meta__();

    const { __created_at__, __updated_at__, __deleted_at__, __document_status__, __created_by__, ...payload } = meta.data;
    if (__deleted_at__) {
      payload.__deleted_at__ = __deleted_at__;
    }

    const definition = { ...payload, __ENTITY__: meta.Entity.name };
    const documentPath = await this.documentPath();
    const base = fileManage.configBase(this.name, documentPath);
    // The definition is code: the .def.ts is its only source.
    writeDefinition(base, definition);
    fs.rmSync(`${base}.json`, { force: true });
    // This tenant has what the file says: it was saved from here.
    await markDefinitionApplied(this.name, readDefinition(base)?.__DEF_HASH__);

    const app = await loopar.getDocument("App", await this.targetApp());
    await app.bump("patch");
  }

  async getOrphanColumns(){
    if(this.__IS_NEW__) return []

    return await loopar.db.getOrphanColumns(this.name);
  }
}

export {
  Entity
}