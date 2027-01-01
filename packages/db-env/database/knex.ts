'use strict';

import {
  loopar,
  parseDocument,
  isAuditableEntity,
  coerceDocStatus,
  CREATED_BY_COLUMN,
  VERSION_COLUMN,
  AUDIT_COLUMN_SET,
  decodeValues,
  encodeValues,
  jsonObject,
  storageMessage,
} from "loopar";
import EventEmitter from "events";
import Connector from "./core/knex/connector.ts";
import { safeDefaultForType } from "./core/knex/core.ts";
import { translateMoment } from "./core/knex/business-clock.ts";
import { applyCondition } from "./core/knex/op-translator.ts";
import type { DeleteRowOptions, Pagination, Row, UpdateRowOptions, WriteSingleOptions } from "./types.ts";

const isAuditColumnName = f => AUDIT_COLUMN_SET.has(f);

/** The entity whose rows are the records of the single entities. */
const SINGLE = "Single";
const isSingleValue = (field) => field !== "id" && field !== "name" && !isAuditColumnName(field);
/** What a storage entity keeps is asked to the entity it belongs to, never to it. */
const refuseStorage = (document) => {
  const ref = typeof document === "string" ? loopar.getRef?.(document) : document?.__REF__;
  if (ref?.is_storage) loopar.throw({ code: 400, message: storageMessage(ref.__NAME__) });
};
const isSingleEntity = (document) => !!(typeof document === "string" && loopar.getRef(document)?.is_single);

export class KnexORM extends Connector {
  /** Set by setPage(); makePagination() falls back to defaults. */
  declare pagination: Pagination | undefined;
  executionTimeInsertedIds = {};
  /** PostgreSQL: the sequence behind each table's `id`, once it is known to be past every row (null: it has none). */
  #idSequences = new Map<string, string | null>();

  static _bus = new EventEmitter();
  static _pipeline = new Map();

  static on(event, handler) {
    if (event.startsWith("before")) {
      const handlers = KnexORM._pipeline.get(event) || [];
      handlers.push(handler);
      KnexORM._pipeline.set(event, handlers);
    } else {
      KnexORM._bus.on(event, handler);
    }
  }

  static off(event, handler) {
    if (event.startsWith("before")) {
      const handlers = KnexORM._pipeline.get(event) || [];
      KnexORM._pipeline.set(event, handlers.filter(h => h !== handler));
    } else {
      KnexORM._bus.off(event, handler);
    }
  }

  static once(event, handler) {
    if (event.startsWith("before_")) {
      const wrapper = async (payload) => {
        await handler(payload);
        KnexORM.off(event, wrapper);
      };
      KnexORM.on(event, wrapper);
    } else {
      KnexORM._bus.once(event, handler);
    }
  }

  async #emitBefore(event, payload) {
    // Stamp the tenant on every event payload. The bus is STATIC (process-
    // global): today each process serves one tenant so this is redundant,
    // but any future shared-process mode needs listeners to be able to
    // filter by tenant — and having it now means handlers can already be
    // written tenant-aware.
    // `db`: the emitting instance — handlers query through it so they join
    // its transaction (the pipeline is static, shared by every instance).
    payload = { tenant: loopar.tenantId, db: this, ...payload };
    const document = payload?.document;
    const events = [event, document ? `${event}:${document}` : null].filter(Boolean);

    for (const ev of events) {
      const handlers = KnexORM._pipeline.get(ev) || [];
      for (const handler of handlers) {
        await handler(payload);
      }
    }
  }

  #emitAfter(event, payload) {
    // Same tenant stamp as #emitBefore — see comment there.
    payload = { tenant: loopar.tenantId, ...payload };

    // after* listeners are fire-and-forget and may query (Document History
    // inserts a row). Emitted mid-transaction they race endTransaction and
    // hit "Transaction query already complete". Queue them and dispatch once
    // the commit lands; drop them on rollback (the change never happened).
    if (this.transaction) {
      this.txState().after.push([event, payload]);
      return;
    }
    KnexORM.#dispatchAfter(event, payload);
  }

  static #dispatchAfter(event, payload) {
    const document = payload?.document;
    KnexORM._bus.emit(event, payload);
    if (document) KnexORM._bus.emit(`${event}:${document}`, payload);
  }

  async endTransaction() {
    // The queue lives with the transaction: a rollback drops both.
    const pending = this.txState()?.after ?? [];
    await super.endTransaction(); // throws (and rolls back) on commit failure → pending dropped
    for (const [event, payload] of pending) KnexORM.#dispatchAfter(event, payload);
  }

  dbFielTypeCanHaveDefaultValue(fieldType) {
    return [
      "varchar", "text", "int", "bigint", "tinyint", "smallint",
      "mediumint", "float", "double", "decimal",
      "date", "datetime", "timestamp", "time", "year",
    ].includes(fieldType);
  }

  isValidDefaultValue(value, type) {
    if (value === null) return true;
    switch (type) {
      case "int": case "bigint": case "tinyint": case "smallint":
      case "mediumint": case "float": case "double": case "decimal":
        return !isNaN(value);
      case "date": case "datetime": case "timestamp": case "time": case "year":
        return !isNaN(Date.parse(value));
      default:
        return true;
    }
  }

  buildWhereCb(condition) {
    if (!condition) return null;
    const hasContent =
      Object.keys(condition).length > 0 ||
      Object.getOwnPropertySymbols(condition).length > 0;
    if (!hasContent) return null;
    return (qb) => applyCondition(qb, condition);
  }

  async WHERE(condition = null) {
    const cb = this.buildWhereCb(condition);
    if (!cb) return { sql: "", bindings: [] };
    const probe = this.knex.queryBuilder().table("__loopar_where_probe__").where(cb);
    const compiled = probe.toSQL();
    const match = compiled.sql.match(/\bwhere\b\s+(.+)$/i);
    return {
      sql:      match ? match[1] : "",
      bindings: compiled.bindings || [],
    };
  }

  makePagination() {
    return this.pagination || {
      page: 1, pageSize: 5, totalPages: 4,
      totalRecords: 1, sortBy: "id", sortOrder: "asc",
    };
  }

  setPage(page) {
    if (this.pagination) {
      this.pagination.page = page;
    } else {
      this.pagination = { ...this.makePagination(), page };
    }
  }

  getParseData(data) {
    const STRING_LITERAL_MAP = { null: null, undefined: null, true: true, false: false };
    return Object.entries(data).reduce((acc, [key, value]) => {
      if (value === undefined) { acc[key] = null; return acc; }
      if (value !== null && typeof value === "object" && !(value instanceof Date)) { acc[key] = JSON.stringify(value); return acc; }
      if (typeof value === "string" && Object.prototype.hasOwnProperty.call(STRING_LITERAL_MAP, value)) {
        acc[key] = STRING_LITERAL_MAP[value];
        return acc;
      }
      acc[key] = value;
      return acc;
    }, {});
  }

  async #padOrphanColumns(document, data) {
    const colMap   = await this.getTableColumns(document);
    const dataKeys = new Set(Object.keys(data).map(k => k.toLowerCase()));

    for (const [colLower, meta] of colMap) {
      if (dataKeys.has(colLower)) continue;

      if (this.#isSqlFunctionDefault(meta.default)) {
        continue;
      }

      if (meta.default !== null && meta.default !== undefined) {
        data[meta.name] = this.#unquoteSqlDefault(meta.default);
      } else if (meta.nullable) {
        data[meta.name] = null;
      } else {
        data[meta.name] = safeDefaultForType(meta.type);
      }
    }

    return data;
  }

  /**
   * Table introspection returns string defaults as SQL literals — SQLite's
   * dflt_value for `DEFAULT 'all'` is the 5-char string `'all'` (quotes
   * included). Padding a missing column with that literal stores the quotes.
   */
  #unquoteSqlDefault(value) {
    if (typeof value !== "string") return value;
    const v = value.trim();
    if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) {
      return v.slice(1, -1).replace(/''/g, "'");
    }
    if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
      return v.slice(1, -1);
    }
    return value;
  }

  #isSqlFunctionDefault(value) {
    if (typeof value !== "string") return false;
    const v = value.trim().toLowerCase();
    if (!v) return false;
    if (/^current_(timestamp|date|time)\b/.test(v)) return true;
    if (/^[a-z_][a-z0-9_]*\s*\(/.test(v)) return true;
    return false;
  }

  #isAuditable(document) {
    return isAuditableEntity(loopar.getRef?.(document));
  }

  async insertRow(document, data: Row = {}, isSingle: boolean | number = false) {
    if (isSingle) return await this.writeSingle(document, data);
    refuseStorage(document);

    data = this.getParseData(data);
    data = await this.filterToTableColumns(document, data);
    data = await this.#padOrphanColumns(document, data);

    if (this.#isAuditable(document)) {
      const now = this.qx().fn.now();
      if (data.__created_at__ == null) data.__created_at__ = now;
      if (data.__updated_at__ == null) data.__updated_at__ = now;
      data.__document_status__ = coerceDocStatus(data.__document_status__);
      // A new row starts at the column default (0), whatever the payload says.
      delete data[VERSION_COLUMN];
      await this.#stampCreatedBy(document, data);
    }

    await this.#emitBefore("beforeCreate", { document, doc: data });

    if (this.#isAuditable(document) && data.name) {
      const stale = await this.qx()(document)
        .where({ name: data.name })
        .whereNotNull("__deleted_at__")
        .first();

      if (stale) {
        const restorePayload: Row = { ...data, __deleted_at__: null };
        delete restorePayload.id;
        await this.qx()(document).where({ id: stale.id }).update(restorePayload);
        data.id = stale.id;
        data.__restored__ = true;
        this.#emitAfter("afterCreate", { document, doc: data });
        console.log([`[insertRow] restored soft-deleted ${document}:${data.name} (id=${stale.id})`]);
        return;
      }
    }

    const nextId    = parseInt(await this.nextId(document)) || 1;
    const currentId = parseInt(data.id) || 0;
    data.id = currentId && currentId >= nextId ? currentId : nextId;

    await this.#insertWithId(document, data);
    // An id ahead of the sequence: the next ones follow it.
    if (data.id > nextId) this.#idSequences.delete(document);

    this.#emitAfter("afterCreate", { document, doc: data });
  }

  async maxId(document) {
    const result = await this.qx()(document).max("id as max").first();
    return result?.max || 0;
  }

  /**
   * The id of the next record. Several processes write in one site (the cores
   * of config/core.json, a reload that overlaps, a script), so on PostgreSQL
   * the database gives it: no two of them get the same, and none waits for
   * another's transaction. Elsewhere it is the highest one plus one, and
   * #insertWithId() deals with the one another process took first.
   */
  async nextId(document) {
    const sequence = this.isPostgresLike ? await this.#idSequence(document) : null;
    if (sequence) {
      const [row] = this.unwrapRawRows(await this.qx().raw("select nextval(?::regclass) as id", [sequence]));
      return Number(row.id);
    }
    const maxId   = await this.maxId(document);
    const tracked = this.executionTimeInsertedIds[document] || 0;
    this.executionTimeInsertedIds[document] = Math.max(maxId, tracked) + 1;
    return this.executionTimeInsertedIds[document];
  }

  /**
   * The sequence of a table's `id`. Rows written with an id of their own (an
   * import, a restored backup, older versions of the framework) leave it
   * behind: it is moved past them the first time a process uses it.
   */
  async #idSequence(document): Promise<string | null> {
    const known = this.#idSequences.get(document);
    if (known !== undefined) return known;
    const table = this.escapeId(document);
    // Only when `id` is the key: that is what #insertWithId() leans on.
    const [row] = this.unwrapRawRows(await this.qx().raw(
      `select pg_get_serial_sequence(?, 'id') as name where exists (
         select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
         where i.indrelid = ?::regclass and i.indisunique and i.indnatts = 1 and i.indpred is null and a.attname = 'id')`, [table, table]));
    const sequence = row?.name ?? null;
    if (sequence) {
      await this.qx().raw(
        `select setval(?::regclass, m.top) from (select max(id) as top from ${table}) m where m.top >= (select last_value from ${sequence})`, [sequence]);
    }
    this.#idSequences.set(document, sequence);
    return sequence;
  }

  /**
   * Inserts a row with the id it was given or, when somebody took it first,
   * with another one. On PostgreSQL the conflict must not be an error: it
   * would end the open transaction.
   */
  async #insertWithId(document, data) {
    if (this.isPostgresLike && this.#idSequences.get(document)) {
      for (let tries = 0; tries < 20; tries++) {
        const written = await this.qx()(document).insert(data).onConflict("id").ignore().returning("id");
        if (written.length) return;
        this.#idSequences.delete(document);
        data.id = await this.nextId(document);
      }
    }
    try {
      await this.qx()(document).insert(data);
    } catch (e) {
      if (!this.#isTakenId(document, e)) throw e;
      delete data.id; // the database numbers it
      const [id] = await this.qx()(document).insert(data);
      data.id = Number(id);
    }
  }

  /** The error of an id that is already in the table (SQLite, MySQL), not of any other unique column. */
  #isTakenId(document, error) {
    const message = String(error?.message || "");
    return (this.isSQLiteLike && message.includes(`UNIQUE constraint failed: ${document}.id`))
      || (this.isMySQLLike && error?.code === "ER_DUP_ENTRY" && /for key '(?:[^']*\.)?PRIMARY'/.test(message));
  }

  async setValue(...args) {
    const a = loopar.utils.args(["document", "field", "value", "name"], args);
    const { document, field, value, name } = a;

    refuseStorage(document);
    if (isSingleEntity(document)) return await this.#setSingleValue(document, field, value);

    const condition = typeof name === "object" && name !== null
      ? { ...name }
      : (name ? { name } : {});

    const cb = this.buildWhereCb(condition);
    // Every matching row goes through the before-update checks (links,
    // submitted records), as an update of that one field; then exactly those
    // rows are written. (No after-update events: a direct write stays quiet.)
    let rows = this.qx()(document);
    if (cb) rows = rows.where(cb);
    rows = await rows.select("*");
    if (!rows.length) return;
    let written = value;
    for (const before of rows) {
      const doc = { [field]: value };
      await this.#emitBefore("beforeUpdate", { document, name: before.name, doc, before });
      written = doc[field];
    }

    const update = { [field]: written };
    // A direct write is a change too: a document loaded before it is stale.
    if (field !== VERSION_COLUMN && await this.#isVersioned(document)) update[VERSION_COLUMN] = this.#nextVersion();

    let qb = this.qx()(document).update(update);
    qb = rows.every((r) => r.id != null) ? qb.whereIn("id", rows.map((r) => r.id)) : (cb ? qb.where(cb) : qb);
    await qb;
  }

  /** setValue() of a single: one field of its record, checked and encrypted as saving it would. */
  async #setSingleValue(document, field, value) {
    const meta = loopar.getRef(document).__FIELD_META__?.[field];
    if (!meta) loopar.throw({ code: 400, title: "Validation error", message: `${document} has no field "${field}".` });
    if (meta.element === PASSWORD && meta.secret !== "hash" && value && !loopar.isEncryptedSecret(value)) {
      value = loopar.encryptSecret(String(value));
    }
    await this.writeSingle(document, { [field]: value });
  }

  /** The table counts its writes in `__version__` (auditable and already migrated). */
  async #isVersioned(document) {
    if (typeof document !== "string" || !this.#isAuditable(document)) return false;
    try {
      return (await this.getTableColumns(document)).has(VERSION_COLUMN);
    } catch {
      return false;
    }
  }

  #nextVersion() {
    return this.qx().raw("?? + 1", [VERSION_COLUMN]);
  }

  /** Stored version of a record; null when the table has none or the row is gone. */
  async rowVersion(document, name) {
    if (isSingleEntity(document)) return (await this.#singleRow(loopar.getRef(document).__NAME__))?.version ?? null;
    if (name === undefined || name === null || !(await this.#isVersioned(document))) return null;
    const row = await this.qx()(document).where({ name }).first(VERSION_COLUMN);
    return row ? Number(row[VERSION_COLUMN] ?? 0) : null;
  }

  #staleWrite(document, name) {
    loopar.throw({
      code: 409,
      title: "Record changed",
      message: `${[document, name].filter(Boolean).join(" ")} was changed after it was opened. Reload it to see the latest version, then apply your changes again.`,
    });
  }

  /**
   * `__created_by__` = username that created the row. Always the request
   * user — a payload value is ignored (it is not a user-editable column), so a
   * client can't forge ownership on create. Outside a request (installer,
   * boot, jobs) there is no user and the column stays NULL. Skipped when the
   * table hasn't been re-installed yet and lacks the column.
   */
  async #stampCreatedBy(document, data) {
    const colMap = await this.getTableColumns(document);
    if (!colMap.has(CREATED_BY_COLUMN)) {
      delete data[CREATED_BY_COLUMN];
      return;
    }
    const user = loopar.auth?.user?.() ?? null;
    data[CREATED_BY_COLUMN] = user;
  }

  /**
   * `options.expectedVersion`: the `__version__` the caller read. The row is
   * written only if it still has it (409 otherwise); every write adds one.
   */
  async updateRow(document, name, data: Row = {}, options: UpdateRowOptions | boolean | number = {}) {
    // Older callers pass `is_single` here: only an options object counts.
    const { expectedVersion = null }: UpdateRowOptions = (options && typeof options === "object") ? options : {};
    refuseStorage(document);
    if (isSingleEntity(document)) return await this.writeSingle(document, data, { expectedVersion });
    data = this.getParseData(data);
    delete data.id;
    delete data[VERSION_COLUMN];
    // Immutable after insert — never accept it on update.
    delete data[CREATED_BY_COLUMN];
    // A record's name is its identity: references point to it. It never
    // changes through an update (renaming is an operation of its own).
    if (data.name != null && data.name !== "" && String(data.name) !== String(name)) {
      loopar.throw({ code: 400, title: "Validation error", message: `The name of ${document} "${name}" can't be changed.` });
    }
    data = await this.filterToTableColumns(document, data);

    const auditable = this.#isAuditable(document);
    if (auditable) {
      data.__updated_at__ = this.qx().fn.now();
      // `__document_status__` is NOT NULL with DOC_STATUS.ACTIVE default. If
      // a caller sent the key with null/undefined (happens when a doc's
      // __DATA__ has the slot but no value, e.g. valuesToSetDataBase pulled
      // it through getParseData which canonicalises undefined → null), we
      // strip it so the UPDATE leaves the existing row value alone instead
      // of trying to write NULL into a NOT NULL column.
      if ('__document_status__' in data) {
        if (data.__document_status__ == null) {
          delete data.__document_status__;
        } else {
          data.__document_status__ = coerceDocStatus(data.__document_status__);
        }
      }
    }

    let before = null;
    if (auditable) {
      before = await this.qx()(document).where({ name }).first();
    }

    const versioned = await this.#isVersioned(document);
    const guarded = versioned && expectedVersion !== null && expectedVersion !== undefined;
    if (guarded && before && Number(before[VERSION_COLUMN] ?? 0) !== Number(expectedVersion)) {
      this.#staleWrite(document, name);
    }

    await this.#emitBefore("beforeUpdate", { document, name, doc: data, before });

    if (versioned) data[VERSION_COLUMN] = this.#nextVersion();
    let qb = this.qx()(document).where({ name });
    // Compare and write in one statement: of two saves over the same version only one lands.
    if (guarded) qb = qb.where(VERSION_COLUMN, Number(expectedVersion));
    const written = await qb.update(data);
    if (guarded && before && written === 0) this.#staleWrite(document, name);

    // The written version as a number (data holds the `+ 1` expression):
    // listeners and realtime payloads need the value, not the knex Raw.
    const doc = { ...data, name };
    if (versioned) doc[VERSION_COLUMN] = await this.#writtenVersion(document, name, before);
    this.#emitAfter("afterUpdate", { document, doc, before });
  }

  async #writtenVersion(document, name, before) {
    if (before && before[VERSION_COLUMN] != null) return Number(before[VERSION_COLUMN]) + 1;
    const row = await this.qx()(document).where({ name }).first(VERSION_COLUMN);
    return row ? Number(row[VERSION_COLUMN]) : null;
  }

  async deleteRow(document, name, opts: DeleteRowOptions | boolean = {}) {
    if (typeof opts === "boolean") opts = { force: !opts };
    const { force = false } = opts;
    refuseStorage(document);

    await this.#emitBefore("beforeDelete", { document, doc: { name } });

    const auditable = this.#isAuditable(document);
    if (force || !auditable) {
      await this.qx()(document).where({ name }).delete();
    } else {
      const now = this.qx().fn.now();
      await this.qx()(document).where({ name }).update({
        __deleted_at__: now,
        __updated_at__: now,
        ...(await this.#isVersioned(document) ? { [VERSION_COLUMN]: this.#nextVersion() } : {}),
      });
    }

    this.#emitAfter("afterDelete", { document, doc: { name } });
  }

  /**
   * Deletes every row matching `condition`. Each row goes through the
   * before/after delete events on its own (integrity checks, history).
   */
  async deleteWhere(document, condition) {
    refuseStorage(document);
    const cb = this.buildWhereCb(condition);
    if (!cb) {
      throw new Error("[deleteWhere] condition is required — refusing to delete all rows");
    }

    const rows = await this.qx()(document).where(cb).select("*");
    if (!rows.length) return;
    for (const doc of rows) await this.#emitBefore("beforeDelete", { document, doc });

    // By id: exactly the rows that were checked (a row written meanwhile isn't swept along).
    if (rows.every((r) => r.id != null)) await this.qx()(document).whereIn("id", rows.map((r) => r.id)).delete();
    else await this.qx()(document).where(cb).delete();

    for (const doc of rows) this.#emitAfter("afterDelete", { document, doc });
  }

  async getValue(...args) {
    const a = loopar.utils.args(["document", "field", "name"], args);
    const { document, field, name } = a;
    const ifNotFound = a.ifNotFound ?? "throw";
    const includeDeleted  = a.includeDeleted  ?? false;

    try {
      const condition = typeof name === "object" && name !== null
        ? { ...name }
        : (name ? { name } : {});

      const result = await this.getDoc(document, condition, [field], { includeDeleted });
      if (!result) return null;
      return typeof field === "object" ? result : result[field];
    } catch (e) {
      if (ifNotFound === "throw") throw e;
      return ifNotFound;
    }
  }

  async getParseDoc(...args: unknown[]) {
    return parseDocument(args[0], await this.getDoc(...args));
  }

  async getDoc(...args) {
    const a = loopar.utils.args(["document", "name", "fields"], args);
    let document = a.document;
    const name = a.name;
    let fields = Array.isArray(a.fields) ? a.fields : ["*"];
    const includeDeleted = a.includeDeleted ?? false;

    const ref = typeof document === "object" ? document.__REF__ : loopar.getRef(document);
    document = typeof document === "object" ? document.name : document;
    document = document === "Document" ? "Entity" : document;
    fields = fields[0] === "*"
      ? ref.__FIELDS__
      : fields.filter(field => ref.__FIELDS__.includes(field));

    if (!isAuditableEntity(ref)) {
      // (A single has its row's version: what its form is checked against.)
      fields = fields.filter(f => !isAuditColumnName(f) || (ref.is_single && f === VERSION_COLUMN));
    }

    if (!ref.is_single) {
      try {
        const colMap = await this.getTableColumns(document);
        const existing = new Set();
        for (const [, meta] of colMap) existing.add(meta.name);
        fields = fields.filter(f => existing.has(f));
      } catch {
        // If we can't read columns, fall through with the raw fields.
      }
    }

    return await this.getRow({
      table: document,
      id: name,
      fields,
      isSingle: ref.is_single,
      includeDeleted,
    });
  }

  async getRow(...args) {
    const a = loopar.utils.args(["table", "id", "fields"], args);
    const table  = a.table;
    const id = a.id;
    const fields = Array.isArray(a.fields) ? a.fields : ["*"];
    const isSingle = a.isSingle ?? false;
    const includeDeleted = a.includeDeleted ?? false;

    this.setPage(1);
    const condition = id ? (typeof id === "object" ? id : { name: id }) : {};
    const rows = await this.getList({
      document: table,
      fields,
      filter: condition,
      options: { isSingle, includeDeleted },
    });
    return rows.length ? rows[0] : null;
  }

  // ── Singles ───────────────────────────────────────────────────────────────
  // An entity with one record and no table of its own: its values are one row
  // of `Single` (name = the entity), all of them in its `data` (JSON, typed by
  // the entity's fields: loopar/core/global/json-values.ts).

  /** Its row, whoever asks for it; `lock`: kept until the transaction ends. */
  async #singleRow(document, { lock = false } = {}) {
    let qb = this.qx()(SINGLE).where({ name: document }).first("id", "data", VERSION_COLUMN, "__deleted_at__");
    if (lock && !this.isSQLiteLike) qb = qb.forUpdate();
    const row = await qb;
    if (!row) return null;
    return { id: row.id, version: Number(row[VERSION_COLUMN] ?? 0), data: row.__deleted_at__ ? {} : jsonObject(row.data), deleted: !!row.__deleted_at__ };
  }

  /**
   * The stored values of a single as code reads them, or null when it was
   * never saved. Every one of them, also those of fields it no longer has.
   */
  async singleValues(document): Promise<Row | null> {
    const ref = loopar.getRef(document);
    const row = await this.#singleRow(ref?.__NAME__ || document);
    return row && !row.deleted ? decodeValues(row.data, ref?.__FIELD_META__) : null;
  }

  async #readSingle(document, fields = ["*"]) {
    const ref = loopar.getRef(document);
    const name = ref?.__NAME__ || document;
    const row = await this.#singleRow(name);
    const values = row ? decodeValues(row.data, ref?.__FIELD_META__) : {};
    const own = { name, [VERSION_COLUMN]: row?.version ?? null };
    if (fields[0] === "*") return { ...values, ...own };
    return Object.fromEntries(fields.map((f) => [f, (f in own ? own[f] : values[f]) ?? null]));
  }

  /** A moment for a date field of a single, as a column would keep it: inside the JSON the client can't tell it (business-clock.ts). */
  #singleMoment(value, field, meta) {
    const kind = meta?.element === DATE_TIME ? "datetime" : meta?.element === DATE ? "date" : null;
    return translateMoment(value, field, kind, this.dialect);
  }

  /**
   * Writes values of a single: the ones given, the others stay. The row is
   * read and written under its lock, so of two writes at once none loses the
   * other's fields.
   *   expectedVersion  the `__version__` the caller read (409 when it isn't the stored one)
   *   remove           fields that leave the record
   *   quiet            no before/after events (framework paths: migrations, cleanups)
   */
  async writeSingle(document, values: Row = {}, { expectedVersion = null, remove = [], quiet = false }: WriteSingleOptions = {}) {
    const ref = loopar.getRef(document);
    const meta = ref?.__FIELD_META__;
    const name = ref?.__NAME__ || document;
    // Its name is the entity's, and the row's own columns aren't values.
    // ("null" and "undefined" are how a form's empty value may arrive.)
    const doc = Object.fromEntries(Object.entries(values)
      .filter(([field]) => isSingleValue(field))
      .map(([field, value]) => [field, value === "null" || value === "undefined" ? null : this.#singleMoment(value, field, meta?.[field])]));

    await this.withTransaction(async () => {
      let row = await this.#singleRow(name, { lock: true });
      if (!row) {
        // Two first writes at once: one makes the row, both write on it.
        await this.qx()(SINGLE).insert({ name, data: "{}", [VERSION_COLUMN]: 0 }).onConflict("name").ignore();
        row = { ...await this.#singleRow(name, { lock: true }), isNew: true } as any;
      } else if (expectedVersion !== null && expectedVersion !== undefined && row.version !== Number(expectedVersion)) {
        this.#staleWrite(name, "");
      }

      const before = decodeValues(row.data, meta);
      const isNew = !!(row as any).isNew;
      if (!quiet) await this.#emitBefore(isNew ? "beforeCreate" : "beforeUpdate", isNew ? { document: name, doc } : { document: name, name, doc, before });

      const data = { ...row.data, ...encodeValues(doc, meta) };
      for (const field of remove) delete data[field];
      await this.qx()(SINGLE).where({ id: row.id }).update({
        data: JSON.stringify(data),
        [VERSION_COLUMN]: row.version + 1,
        __updated_at__: this.qx().fn.now(),
        ...(row.deleted ? { __deleted_at__: null } : {}),
      });

      if (!quiet) this.#emitAfter(isNew ? "afterCreate" : "afterUpdate", { document: name, doc: { ...doc, name, [VERSION_COLUMN]: row.version + 1 }, before });
    });
  }

  async getList(...args) {
    const a = loopar.utils.args(["document", "fields", "filter", "options"], args);
    const document = a.document;
    const fields = Array.isArray(a.fields) ? a.fields : ["*"];
    const filter = a.filter ?? {};

    const opts = a.options ?? {};
    const isSingle = opts.isSingle ?? a.isSingle ?? false;
    const all = opts.all ?? a.all ?? false;
    const includeDeleted = opts.includeDeleted ?? a.includeDeleted ?? false;

    // One record: there is nothing to filter.
    if (isSingle) return [await this.#readSingle(document, fields)];
    refuseStorage(document);

    let qb = this.qx()(document);
    qb = fields[0] === "*" ? qb.select("*") : qb.select(fields);

    const cb = this.buildWhereCb(filter);
    if (cb) qb = qb.where(cb);

    if (!includeDeleted && this.#isAuditable(document)) {
      qb = qb.whereNull("__deleted_at__");
    }

    // `orderBy`: [{ column, order }], already validated by the caller.
    const orderBy = opts.orderBy ?? a.orderBy;
    if (Array.isArray(orderBy) && orderBy.length) qb = qb.orderBy(orderBy);

    if (!all) {
      const { page, pageSize } = this.makePagination();
      qb = qb.limit(pageSize).offset((page - 1) * pageSize);
    }

    return await qb;
  }

  async getAll(...args) {
    const a = loopar.utils.args(["document", "fields", "filter", "options"], args);
    return await this.getList({
      ...a,
      options: { ...(a.options ?? {}), all: true },
    });
  }

  async makeFields(fields = ["*"]) {
    return fields.map(f => f === "*" ? f : this.escapeId(f)).join(", ");
  }

  async hasEntity(constructor, document) {
    if (!constructor) {
      const ref   = loopar.getRef(document);
      // The entity whose table holds `document`'s definition (Entity, Page, a builder…).
      constructor = ref?.__ENTITY__ || "Entity";
    }
    return (await this.count(constructor, { name: document })) > 0;
  }

  async count(document, condition, { includeDeleted = false } = {}) {
    if (!condition) return 0;
    document  = document === "Document" ? "Entity" : document;
    refuseStorage(document);
    // A single: 1 once it was saved.
    if (isSingleEntity(document)) return await this.singleValues(document) ? 1 : 0;
    condition = typeof condition === "object" ? condition : { name: condition };

    let qb = this.qx()(document).count({ count: "id" });
    const cb = this.buildWhereCb(condition);
    if (cb) qb = qb.where(cb);

    // Same rule as getList: soft-deleted rows don't count, or the list's
    // pagination totals ("of N entries", page count) include rows it never shows.
    if (!includeDeleted && this.#isAuditable(document)) {
      qb = qb.whereNull("__deleted_at__");
    }

    const result = await qb.first();
    return Number(result?.count || 0);
  }

  async rawQuery(sql, replacements = []) {
    const result = await this.qx().raw(sql, replacements);
    // MySQL answers [rows, fields].
    return Array.isArray(result) ? this.unwrapRawRows(result) : (result?.rows ?? result);
  }
}

// Bridge ORM-level write events to loopar's `${doc}.changed` channel
// so generic listeners (Realtime, cache-invalidation, etc.) don't have
// to subscribe to before/afterCreate/Update/Delete individually.
KnexORM.on("afterCreate", ({ document }) => loopar.emit(`${document}.changed`));
KnexORM.on("afterUpdate", ({ document }) => loopar.emit(`${document}.changed`));
KnexORM.on("afterDelete", ({ document }) => loopar.emit(`${document}.changed`));

// And to the record's own room (`doc:<Entity>/<name>`): an open form follows
// changes made elsewhere (another user, a workflow, a customer on a link).
// Only the new version travels; the form reloads through its permissions.
// Socket payloads carry plain values only: the written row may hold knex
// expressions (the version is `__version__ + 1`, a Raw that references the
// client — circular, socket.io's hasBinary recurses forever on it).
const docRoom = (document, name) => `doc:${document}/${name}`;
const plainName = (name) => (typeof name === "string" || typeof name === "number" ? String(name) : null);
const plainVersion = (v) => (typeof v === "number" || (typeof v === "string" && v !== "") ? Number(v) : null);
KnexORM.on("afterUpdate", ({ document, doc }) => {
  const name = plainName(doc?.name);
  if (!name) return;
  loopar.emitTo(docRoom(document, name), "updated", { document, name, version: plainVersion(doc[VERSION_COLUMN]) });
});
KnexORM.on("afterDelete", ({ document, doc }) => {
  const name = plainName(doc?.name);
  if (!name) return;
  loopar.emitTo(docRoom(document, name), "deleted", { document, name });
});
