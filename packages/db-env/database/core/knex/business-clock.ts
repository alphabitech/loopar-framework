import { AsyncLocalStorage } from "node:async_hooks";
import type Knex from "knex";
import { isAuditInstant } from "./audit-instants.ts";

/**
 * Dates, translated once and for everybody: every statement the ORM sends goes
 * through here, whoever wrote it (a model, a controller, `loopar.db.getValue`,
 * `loopar.db.qx()`, raw SQL), on every engine.
 *
 *   column                                 what it keeps            how it is read
 *   a `date_time` field                    the Company's wall time  the same text
 *   a `date` field                         a day                    the same text
 *   __created_at__, __updated_at__, …      an instant               an instant
 *
 * So a moment that says its zone (a Date, an ISO ending in "Z" or "-05:00") is
 * turned into what its column keeps, both when it is written and when it is
 * compared with; and a wall time compared with an audit column, into its
 * instant. What already is as the column keeps it is left alone.
 *
 * Reading is the clients' (bun-sqlite-client, bun-postgres-client, and the
 * typeCast of MySQL in connector.ts). The Company's zone is the framework's:
 * it comes through `clock`, set when a tenant starts (loopar.ts).
 */

export interface BusinessClock {
  /** An instant → the Company's wall time, "YYYY-MM-DD HH:mm:ss". */
  toWall(instant: Date): string;
  /** A wall time of the Company → its instant; null when it can't be read. */
  toInstant(wall: string): Date | null;
  /** Makes sure the Company's zone is known. */
  ready(): Promise<unknown> | void;
}

let clock: BusinessClock | null = null;
export const setBusinessClock = (next: BusinessClock) => { clock = next; };

type Kind = "instant" | "datetime" | "date" | null;
/** table → column → kind, in lower case. */
type Columns = Map<string, Map<string, Kind>>;

const ZONED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/i;
const WALL = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/;

/** A moment that says its zone. */
const isMoment = (value: unknown): value is Date | string =>
  value instanceof Date || (typeof value === "string" && value.length < 40 && ZONED.test(value));

export function kindOfType(type: unknown): Kind {
  const t = String(type ?? "").toLowerCase();
  return /datetime|timestamp/.test(t) ? "datetime" : t === "date" ? "date" : null;
}

const isSqlite = (dialect: string) => /sqlite/i.test(dialect);

const utcText = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");

/**
 * An instant as an audit column keeps it. SQLite has no type for it: its own
 * clock writes UTC text. MySQL reads a text in its own zone, which the driver
 * takes for this process's: `offset` (minutes ahead of UTC) says when it isn't.
 */
function asInstant(date: Date, dialect: string, offset?: number | null) {
  if (isSqlite(dialect)) return utcText(date);
  return offset == null || offset === -date.getTimezoneOffset() ? date : utcText(new Date(date.getTime() + offset * 60_000));
}

/**
 * `value` as `column` keeps it. `kind`: what the column is, null when it isn't
 * known: then a Date is taken for a date_time and a text is not touched (it
 * may be a text column that keeps an ISO).
 */
export function translateMoment(value: any, column: string, kind: Kind, dialect: string, { comparing = false, offset = null as number | null } = {}) {
  if (!clock) return value;
  const audit = isAuditInstant(column);
  if (audit && comparing && typeof value === "string" && WALL.test(value)) {
    const at = clock.toInstant(value);
    return at ? asInstant(at, dialect, offset) : value;
  }
  if (!isMoment(value)) return value;
  const date = new Date(value);
  if (isNaN(date.getTime())) return value;
  if (audit) return asInstant(date, dialect, offset);
  if (kind === "datetime" || (kind === null && value instanceof Date)) return clock.toWall(date);
  return kind === "date" ? clock.toWall(date).slice(0, 10) : value instanceof Date ? date.toISOString() : value;
}

// ---- the columns of the database ------------------------------------------

const known = new WeakMap<object, { columns: Columns; stale: boolean; version: number }>();

/** The schema changed: read it again when it is needed. */
export function forgetDateColumns(config: object | undefined) {
  const entry = config && known.get(config);
  if (entry) { entry.stale = true; entry.version++; }
}

const DATE_COLUMNS = {
  sqlite: `select m.name as t, p.name as c, p.type as k from sqlite_master m join pragma_table_info(m.name) p
    where m.type = 'table' and (lower(p.type) like '%datetime%' or lower(p.type) like '%timestamp%' or lower(p.type) = 'date')`,
  postgres: `select table_name as t, column_name as c, data_type as k from information_schema.columns
    where table_schema = current_schema() and (data_type like 'timestamp%' or data_type = 'date')`,
  mysql: `select table_name as t, column_name as c, data_type as k from information_schema.columns
    where table_schema = database() and data_type in ('datetime', 'timestamp', 'date')`,
};

async function readColumns(client: any): Promise<Columns> {
  const sql = isSqlite(client.dialect) ? DATE_COLUMNS.sqlite : /postgres/i.test(client.dialect) ? DATE_COLUMNS.postgres : DATE_COLUMNS.mysql;
  const result = await client.raw(sql);
  const rows = Array.isArray(result) ? (Array.isArray(result[0]) ? result[0] : result) : result.rows;
  const columns: Columns = new Map();
  for (const { t, c, k } of rows) {
    const table = String(t).toLowerCase();
    if (!columns.has(table)) columns.set(table, new Map());
    columns.get(table)!.set(String(c).toLowerCase(), kindOfType(k));
  }
  return columns;
}

/** `"Invoice as i"`, `{ i: "Invoice" }`, `"schema.Invoice"` → invoice */
function tableOf(table: any): string | null {
  const name = typeof table === "string" ? table : table && typeof table === "object" ? Object.values(table)[0] : null;
  return typeof name === "string" ? name.split(/\s+as\s+/i)[0].trim().split(".").pop()!.toLowerCase() : null;
}

/** What a column is: in the query's own table or, for a joined or nested one, where every table that has it agrees. */
function kindIn(columns: Columns | undefined, table: string | null, column: string): Kind {
  if (!columns) return null;
  const own = table ? columns.get(table)?.get(column) : undefined;
  if (own !== undefined) return own;
  const kinds = new Set<Kind>();
  for (const of of columns.values()) if (of.has(column)) kinds.add(of.get(column)!);
  return kinds.size === 1 ? [...kinds][0] : null;
}

// ---- the statements --------------------------------------------------------

/** Puts every moment of a query as its column keeps it. Doing it twice changes nothing. */
function translate(builder: any, client: any) {
  const columns = known.get(client.config)?.columns;
  const table = tableOf(builder._single?.table);
  const put = (value: any, column: unknown, comparing: boolean) => {
    if (typeof column !== "string") return value;
    const name = column.split(".").pop()!.toLowerCase();
    if (!comparing && !isMoment(value)) return value;
    return translateMoment(value, name, kindIn(columns, table, name), client.dialect, { comparing, offset: client.config.serverOffset ?? null });
  };
  const row = (data: any) => {
    if (!data || typeof data !== "object" || Array.isArray(data) || data.toSQL) return data;
    let out = data;
    for (const [column, value] of Object.entries(data)) {
      const next = put(value, column, false);
      if (next !== value) { if (out === data) out = { ...data }; out[column] = next; }
    }
    return out;
  };

  const single = builder._single;
  for (const verb of ["insert", "update", "upsert"]) {
    if (single[verb]) single[verb] = Array.isArray(single[verb]) ? single[verb].map(row) : row(single[verb]);
  }
  if (single.merge?.updates) single.merge.updates = row(single.merge.updates);

  for (const part of builder._statements) {
    if (!("value" in part) || part.column === undefined || /like/i.test(String(part.operator ?? ""))) continue;
    part.value = Array.isArray(part.value) ? part.value.map((v: any) => put(v, part.column, true)) : put(part.value, part.column, true);
  }
}

/** Whether a query may carry a moment to translate (a nested condition isn't known until it is compiled). */
function carriesMoments(builder: any) {
  const inRow = (data: any) => data && typeof data === "object" && !data.toSQL && Object.values(data).some(isMoment);
  const { insert, update, upsert } = builder._single ?? {};
  if ([insert, update, upsert].some((d) => (Array.isArray(d) ? d.some(inRow) : inRow(d)))) return true;
  return (builder._statements ?? []).some((part: any) => typeof part.value === "function"
    || (Array.isArray(part.value) ? part.value : [part.value]).some((v: any) => isMoment(v)
      || (typeof v === "string" && typeof part.column === "string" && isAuditInstant(part.column.split(".").pop()!) && WALL.test(v))));
}

/** Learning the Company's zone is a query too: that one doesn't wait for the zone. */
const learningZone = new AsyncLocalStorage<boolean>();

async function prepare(client: any) {
  if (learningZone.getStore()) return;
  await learningZone.run(true, async () => { await clock?.ready(); });
  const entry = known.get(client.config) ?? { columns: new Map(), stale: true, version: 0 };
  known.set(client.config, entry);
  if (!entry.stale) return;
  // Each query that finds them unread reads them, on its own connection: waiting
  // for another's would lock up an engine with one connection.
  const { version } = entry;
  entry.columns = await readColumns(client);
  if (entry.version === version) entry.stale = false;
}

/** Raw SQL names no column: a Date in it is compared with a date_time. */
const rawBinding = (value: any) => (value instanceof Date && clock && !isNaN(value.getTime()) ? clock.toWall(value) : value);

/** A Knex client whose statements keep the business's clock. */
export function onBusinessClock(Client: typeof Knex.Client): typeof Knex.Client {
  class BusinessClockClient extends (Client as any) {
    queryCompiler(builder: any, formatter: any) {
      translate(builder, this);
      return super.queryCompiler(builder, formatter);
    }

    runner(builder: any) {
      const runner = super.runner(builder);
      if (!builder?._single || !carriesMoments(builder)) return runner;
      const run = runner.run;
      runner.run = async () => { await prepare(this); return await run.call(runner); };
      return runner;
    }

    raw(sql: any, bindings?: any, ...rest: any[]) {
      const own = Array.isArray(bindings) ? bindings.map(rawBinding)
        : bindings && typeof bindings === "object" && !(bindings instanceof Date) && !bindings.toSQL
          ? Object.fromEntries(Object.entries(bindings).map(([k, v]) => [k, rawBinding(v)]))
          : rawBinding(bindings);
      return super.raw(sql, own, ...rest);
    }
  }
  return BusinessClockClient as unknown as typeof Knex.Client;
}
