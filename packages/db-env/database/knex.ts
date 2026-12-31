'use strict';

import {
  loopar,
  parseDocument,
  isAuditableEntity,
  coerceDocStatus,
  CREATED_BY_COLUMN,
  VERSION_COLUMN,
  AUDIT_COLUMN_SET,
} from "loopar";
import EventEmitter from "events";
import Connector from "./core/knex/connector.ts";
import { safeDefaultForType } from "./core/knex/core.ts";
import { applyCondition } from "./core/knex/op-translator.ts";
import type { DeleteRowOptions, Pagination, Row, UpdateRowOptions } from "./types.ts";

const isAuditColumnName = f => AUDIT_COLUMN_SET.has(f);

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

  #canonicalizeEavValue(value) {
    if (value == null) return null;
    if (typeof value === "boolean") return value ? "1" : "0";
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return null;
      return Number.isInteger(value) ? String(value) : String(value);
    }
    // Strings are stored as typed: digit-only text (postal codes, tax ids,
    // phone numbers) keeps its leading zeros and every digit.
    if (typeof value === "string") {
      return value;
    }
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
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
    data = this.getParseData(data);

    if (!isSingle) {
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
    }

    await this.#emitBefore("beforeCreate", { document, doc: data });

    if (isSingle) {
      // `Document Single Values` is in EXCLUDED_AUDIT_TABLES so it doesn't
      // own audit columns. We can't stamp __document_status__ on the
      // payload — the column literally doesn't exist on the table and the
      // INSERT raises "table has no column". The EAV row's "state" is the
      // owning single-doc's responsibility, not the value row's.
      const tbl = "Document Single Values";
      for (const [field, value] of Object.entries(data)) {
        const rowName = `${document}-${field}`;
        const payload = {
          document,
          field,
          value: this.#canonicalizeEavValue(value),
        };

        const existing = await this.qx()(tbl).where({ name: rowName }).first();
        if (existing) {
          await this.qx()(tbl).where({ name: rowName }).update(payload);
        } else {
          await this.qx()(tbl).insert({ name: rowName, ...payload });
        }
      }
    } else {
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
    }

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
    if (name === undefined || name === null || !(await this.#isVersioned(document))) return null;
    const row = await this.qx()(document).where({ name }).first(VERSION_COLUMN);
    return row ? Number(row[VERSION_COLUMN] ?? 0) : null;
  }

  #staleWrite(document, name) {
    loopar.throw({
      code: 409,
      title: "Record changed",
      message: `${document} ${name} was changed after it was opened. Reload it to see the latest version, then apply your changes again.`,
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
      fields = fields.filter(f => !isAuditColumnName(f));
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

  async getDocEAV(document, fields = ["*"], condition = null, { includeDeleted = false } = {}) {
    const sv = "Document Single Values";

    let qb = this.qx()(sv).select("field", "value").where({ document });

    if (condition && Object.keys(condition).length > 0) {
      for (const [fieldName, fieldValue] of Object.entries(condition)) {
        if (fieldName === "__document_status__") continue;

        qb = qb.whereExists(builder => {
          builder.select(this.knex.raw("1"))
            .from(`${sv} as sub`)
            .whereRaw("sub.document = ?", [document])
            .andWhereRaw("sub.field = ?", [fieldName]);

          if (fieldValue !== null && typeof fieldValue === "object") {
            const sym = Object.getOwnPropertySymbols(fieldValue)[0];
            const desc = sym?.description;
            const v = fieldValue[sym];
            switch (desc) {
              case "ne": builder.andWhereRaw("sub.value != ?", [v]); break;
              case "like": builder.andWhereRaw("sub.value LIKE ?", [v]); break;
              case "in": builder.andWhereIn("sub.value", v); break;
              default: builder.andWhereRaw("sub.value = ?", [v]);
            }
          } else {
            builder.andWhereRaw("sub.value = ?", [fieldValue]);
          }
        });
      }
    }

    if (!includeDeleted) {
      qb = qb.whereNotExists(builder => {
        builder.select(this.knex.raw("1"))
          .from(`${sv} as sub`)
          .whereRaw("sub.document = ?", [document])
          .andWhereRaw("sub.field = ?", ["__deleted_at__"])
          .andWhereRaw("sub.value IS NOT NULL");
      });
    }

    if (fields[0] !== "*") {
      qb = qb.whereIn("field", fields);
    }

    const rows = await qb;

    const reconstructed = rows.reduce((acc, row) => ({ ...acc, [row.field]: row.value }), {});

    if (fields[0] !== "*") {
      const result = {};
      fields.forEach(f => { result[f] = reconstructed[f] !== undefined ? reconstructed[f] : null; });
      return [result];
    }

    return [reconstructed];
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

    if (isSingle) return await this.getDocEAV(document, fields, filter, { includeDeleted });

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
    return Array.isArray(result) ? result : (result?.rows ?? result?.[0] ?? result);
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
