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
 * Statements are not named (prepare: false, as pg sends them): the server
 * types each parameter from where it goes, so JSON text lands in a json
 * column as the value it describes, and a table changed by an ALTER never
 * meets a plan prepared for its old columns. Scalars are sent as text, as pg
 * did, so a 0 reaches a boolean column. Arrays and objects are Bun's to encode.
 *
 *   knex({ client: BunPostgresClient, connection: { host, port, user, password, database } })
 */
import { SQL } from 'bun';
import type { Knex } from 'knex';
import Client_PG from 'knex/lib/dialects/postgres/index.js';
import './safe-schema.ts';
import { isAuditInstant } from './audit-instants.ts';

type Settings = {
  host?: string; port?: number; user?: string; password?: string; database?: string;
  ssl?: boolean | Record<string, unknown>; connectionString?: string;
};

/**
 * Scalars go as text, the way pg's prepareValue sent them: the server reads
 * them as the type of their column (Bun would type a JS number as an integer,
 * and `0` into a boolean column fails). Dates, binary data, arrays and
 * objects are Bun's to encode.
 */
function toParam(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  return value;
}

// Column types (OIDs) that carry no zone. A `date` is a day, not an instant:
// it is given as 'YYYY-MM-DD', as SQLite does, so it is the same day in every
// zone and compares as text.
const DATE_OID = 1082;
const TIMESTAMP_OID = 1114;
const TIMESTAMPTZ_OID = 1184;

/*
 * A date_time is a wall time of the business ("2026-12-02 15:00:00"), whatever
 * zone the server is in: it is given back as the text that was stored, as
 * SQLite does. Postgres keeps it in a timestamptz, read in the session's zone
 * (this process's: see connector.ts), so the text is the instant in that zone.
 * As a Date it was another hour wherever server and Company differ — and each
 * save moved it again. The audit columns are instants (now()): they stay Dates.
 */
const wallText = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

function plainDates(result: any, rows: Record<string, unknown>[]) {
  const columns = (result.columns || []).filter((c: { type: number; name: string }) => [DATE_OID, TIMESTAMP_OID, TIMESTAMPTZ_OID].includes(c.type) && !isAuditInstant(c.name));
  if (!columns.length) return;
  for (const row of rows) {
    for (const { name, type } of columns) {
      const v = row[name];
      if (v instanceof Date && !Number.isNaN(v.getTime())) row[name] = type === DATE_OID ? v.toISOString().slice(0, 10)
        : type === TIMESTAMP_OID ? v.toISOString().slice(0, 19).replace('T', ' ') : wallText(v);
    }
  }
}

/**
 * Connections whose socket closed. Bun.SQL would open a new one by itself on
 * the next query, in the same instance: inside a transaction, the rest of its
 * statements would run on their own, outside it, and be saved without the ones
 * before. A closed connection takes no more queries; Knex's pool drops it
 * (`__knex__disposed`, as its pg client does) and opens another.
 */
const closed = new WeakSet<SQL>();

/** The query each connection is running (one at a time: max 1 per connection). */
const running = new WeakMap<SQL, ReturnType<SQL['unsafe']>>();

/**
 * Runs `obj` on the connection; the running query stays reachable for
 * cancelQuery. (Not a #private method: Knex runs transactions on
 * Object.create(client), where those fail.)
 */
async function run(connection: SQL, obj: { sql?: string; bindings?: unknown[] }) {
  if (!obj.sql) throw new Error('The query is empty');
  if (closed.has(connection)) throw new Error('Connection terminated unexpectedly');
  const query = connection.unsafe(obj.sql, (obj.bindings || []).map(toParam));
  running.set(connection, query);
  try {
    return await query;
  } finally {
    if (running.get(connection) === query) running.delete(connection);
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
    let sql: SQL | undefined;
    const onclose = (error?: Error | null) => {
      if (!sql) return;
      closed.add(sql);
      (sql as any).__knex__disposed = error || new Error('Connection terminated unexpectedly');
    };
    // Unnamed statements (see the header).
    sql = s.connectionString
      ? new SQL(s.connectionString, { max: 1, prepare: false, onclose })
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
          onclose,
        });
    // Bun.SQL connects lazily; connect now so a bad host fails here, where Knex expects it.
    const connection = sql;
    return connection.connect().then(() => connection);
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
    const result: any = await run(connection, obj);
    // After a failed statement Postgres answers COMMIT with ROLLBACK, not with
    // an error: nothing was saved, so it can't pass as a commit (knex #6547).
    if (result.command === 'ROLLBACK' && /^\s*commit\b/i.test(obj.sql || '')) {
      throw new Error('The transaction was rolled back, not committed: one of its statements had failed');
    }
    const rows = Array.from(result) as Record<string, unknown>[];
    plainDates(result, rows);
    obj.response = { rows, rowCount: result.count ?? rows.length, command: result.command };
    return obj;
  }

  // Knex streams through pg-query-stream; here the rows are read, then pushed.
  async _stream(connection: SQL, obj: { sql?: string; bindings?: unknown[] }, stream: any) {
    try {
      const result: any = await run(connection, obj);
      const rows = Array.from(result) as Record<string, unknown>[];
      plainDates(result, rows);
      for (const row of rows) stream.write(row);
      stream.end();
    } catch (err) {
      stream.emit('error', err);
      throw err;
    }
  }

  /** A timed-out query (`.timeout(ms, { cancel: true })`): Bun asks the server to stop it. */
  async cancelQuery(connectionToKill: SQL) {
    running.get(connectionToKill)?.cancel();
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
