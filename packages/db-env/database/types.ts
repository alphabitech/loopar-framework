/**
 * Shapes shared by the ORM layer. Types only: erased at runtime.
 */
import type { Knex } from "knex";

/** A tenant's database configuration (sites/<tenant>/config/db.config.json). */
export interface DbConfig {
  dialect?: string;
  database?: string;
  connection?: Record<string, any>;
  [key: string]: unknown;
}

/** A table row / payload, keyed by column name. */
export type Row = Record<string, any>;

/** What an entity save tells the ORM about the entity (Entity.save). */
export interface EntityMeta {
  name?: string;
  is_static?: unknown;
  is_child?: unknown;
  is_single?: unknown;
  is_audited?: unknown;
}

/** An Error carrying the HTTP shape the router answers with. */
export type HttpError = Error & {
  status?: number;
  code?: number | string;
  title?: string;
  expose?: boolean;
};

/** One open transaction of a connection (core.ts txState). */
export interface TxState {
  trx: Knex.Transaction | null;
  after: Array<() => unknown>;
}

/** List pagination (makePagination / setPage). */
export interface Pagination {
  page: number;
  pageSize: number;
  totalPages: number;
  totalRecords: number;
  sortBy: string;
  sortOrder: string;
}

export interface UpdateRowOptions {
  /** The `__version__` the caller read: the row is written only if it still has it. */
  expectedVersion?: number | null;
}

export interface WriteSingleOptions extends UpdateRowOptions {
  /** Fields whose stored value is removed. */
  remove?: string[];
  /** Without the before/after events. */
  quiet?: boolean;
}

export interface DeleteRowOptions {
  force?: boolean;
}
