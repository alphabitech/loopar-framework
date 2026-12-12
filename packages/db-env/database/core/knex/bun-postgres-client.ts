/**
 * Knex client for PostgreSQL on Bun's built-in driver (Bun.SQL) — no `pg`
 * package.
 *
 * Knex's SQL (query builder, schema, pg dialect) is untouched: this only swaps
 * the driver under Knex's pg client. Each pooled Knex connection is a Bun.SQL
 * instance capped at ONE physical connection (`max: 1`), so Knex keeps owning
 * the pool and a transaction's BEGIN…COMMIT always runs on the same socket.
 *
 * Responses are shaped like pg's Result ({ rows, rowCount, command }) because
 * Knex's processResponse — and any `knex.raw(...).rows` caller — reads them.
 *
 *   knex({ client: BunPostgresClient, connection: { host, port, user, password, database } })
 */
import { SQL } from 'bun';
import type { Knex } from 'knex';
import Client_PG from 'knex/lib/dialects/postgres/index.js';

type Settings = {
  host?: string; port?: number; user?: string; password?: string; database?: string;
  ssl?: boolean | Record<string, unknown>; connectionString?: string;
};

/** pg's array literal for JS arrays: ['a', null] → {"a",NULL}. */
function arrayLiteral(value: unknown[]): string {
  const items = value.map((v) => {
    if (v === null || v === undefined) return 'NULL';
    if (Array.isArray(v)) return arrayLiteral(v);
    if (v instanceof Date) v = v.toISOString();
    else if (typeof v === 'object') v = JSON.stringify(v);
    return `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  });
  return `{${items.join(',')}}`;
}

/** Bind values the way pg's prepareValue does for what Bun.SQL wouldn't map. */
function toParam(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date || ArrayBuffer.isView(value)) return value;
  if (Array.isArray(value)) return arrayLiteral(value);
  return JSON.stringify(value);
}

// Column types (OIDs) that carry no zone: Bun.SQL reads them as UTC, pg as
// local wall time. `date` 2026-12-11 must stay Dec 11 in America/New_York.
const DATE_OID = 1082;
const TIMESTAMP_OID = 1114;

/** pg's reading of a zone-less value: the same wall-clock fields, in local time. */
const asLocal = (d: Date) => new Date(
  d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(),
  d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds(),
);

function localizeZonelessDates(result: any, rows: Record<string, unknown>[]) {
  const names = (result.columns || [])
    .filter((c: { type: number }) => c.type === DATE_OID || c.type === TIMESTAMP_OID)
    .map((c: { name: string }) => c.name);
  if (!names.length) return;
  for (const row of rows) {
    for (const name of names) {
      const v = row[name];
      if (v instanceof Date && !Number.isNaN(v.getTime())) row[name] = asLocal(v);
    }
  }
}

class BunPostgres extends Client_PG {
  declare connectionSettings: Settings;
  declare version: string | undefined;
  declare logger: { warn(msg: string): void };
  declare _parseVersion: (versionString: string) => string;
  declare setSchemaSearchPath: (connection: SQL, searchPath?: string | string[]) => Promise<boolean>;

  _driver() {
    return SQL;
  }

  _acquireOnlyConnection() {
    const s = this.connectionSettings;
    // prepare: false → unnamed statements with untyped parameters, as pg sends
    // them. Prepared statements make Bun type each parameter from the server's
    // guess and JSON-encode it for json/jsonb columns, so a JSON *string* was
    // stored as a quoted JSON string instead of the object it describes.
    const sql = s.connectionString
      ? new SQL(s.connectionString, { max: 1, prepare: false })
      : new SQL({
          adapter: 'postgres',
          hostname: s.host || 'localhost',
          port: s.port || 5432,
          username: s.user,
          password: s.password,
          database: s.database,
          ...(s.ssl ? { tls: s.ssl } : {}),
          max: 1,
          prepare: false,
        });
    // Bun.SQL connects lazily; connect now so a bad host fails here, where Knex expects it.
    return sql.connect().then(() => sql);
  }

  async acquireRawConnection() {
    const connection = await this._acquireOnlyConnection();
    if (!this.version) this.version = await this.checkVersion(connection);
    await this.setSchemaSearchPath(connection);
    return connection;
  }

  async destroyRawConnection(connection: SQL) {
    await connection.close();
  }

  async checkVersion(connection: SQL) {
    const [row] = await connection.unsafe('select version();');
    return this._parseVersion(row.version);
  }

  async _query(connection: SQL, obj: { sql?: string; bindings?: unknown[]; response?: unknown }) {
    if (!obj.sql) throw new Error('The query is empty');
    const result: any = await connection.unsafe(obj.sql, (obj.bindings || []).map(toParam));
    const rows = Array.from(result) as Record<string, unknown>[];
    localizeZonelessDates(result, rows);
    obj.response = { rows, rowCount: result.count ?? rows.length, command: result.command };
    return obj;
  }

  // Knex streams through pg-query-stream; here the rows are read, then pushed.
  async _stream(connection: SQL, obj: { sql?: string; bindings?: unknown[] }, stream: any) {
    if (!obj.sql) throw new Error('The query is empty');
    try {
      const result: any = await connection.unsafe(obj.sql, (obj.bindings || []).map(toParam));
      const rows = Array.from(result) as Record<string, unknown>[];
      localizeZonelessDates(result, rows);
      for (const row of rows) stream.write(row);
      stream.end();
    } catch (err) {
      stream.emit('error', err);
      throw err;
    }
  }

  async cancelQuery() {
    // pg cancels with pg_cancel_backend(processID); Bun.SQL doesn't expose the
    // backend pid, so a timed-out query is left to finish on its own.
    this.logger.warn('[knex] query cancellation is not supported on Bun.SQL');
  }
}

// Knex's setSchemaSearchPath builds the statement, then sends it with pg's
// callback API: hand it a stand-in that sends through Bun.SQL instead.
const pgSetSearchPath = (Client_PG as any).prototype.setSchemaSearchPath;
(BunPostgres.prototype as any).setSchemaSearchPath = function (connection: SQL, searchPath?: string | string[]) {
  const viaBun = { query: (sql: string, cb: (e?: unknown) => void) => connection.unsafe(sql).then(() => cb(), cb) };
  return pgSetSearchPath.call(this, viaBun, searchPath);
};

/** Pass as Knex's `client`. */
export const BunPostgresClient = BunPostgres as unknown as typeof Knex.Client;
