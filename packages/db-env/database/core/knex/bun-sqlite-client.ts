/**
 * Knex client for SQLite on Bun's built-in driver (bun:sqlite) — no native
 * addon to download or compile.
 *
 * Knex's SQL (query builder, schema, sqlite3 dialect quirks) is untouched: this
 * only swaps the driver under Knex's better-sqlite3 client, whose API bun:sqlite
 * mirrors. Statements are compiled once per connection (db.query caches them).
 *
 *   knex({ client: BunSQLiteClient, connection: { filename }, useNullAsDefault: true })
 */
import { Database } from 'bun:sqlite';
import type { Knex } from 'knex';
import Client_BetterSQLite3 from 'knex/lib/dialects/better-sqlite3/index.js';
import './safe-schema.ts';
import { isAuditInstant, sqliteInstant } from './audit-instants.ts';

class BunSQLite extends Client_BetterSQLite3 {
  declare connectionSettings: { filename: string; options?: { readonly?: boolean } };
  declare _formatBindings: (bindings?: unknown[]) => any[];

  _driver() {
    return Database;
  }

  async acquireRawConnection() {
    const options = this.connectionSettings.options || {};
    const db = options.readonly
      ? new Database(this.connectionSettings.filename, { readonly: true })
      : new Database(this.connectionSettings.filename, { create: true, readwrite: true });
    // Off on purpose (it is SQLite's default, but a build can change it): Knex
    // changes a column by rebuilding its table, and with foreign keys on that
    // DROP TABLE deletes the rows referencing it in cascade (knex #6614).
    // Loopar checks references in the ORM (core/document/referential-integrity.ts).
    db.exec('PRAGMA foreign_keys = OFF');
    return db;
  }

  async destroyRawConnection(connection: Database) {
    connection.close();
  }

  async _query(connection: Database, obj: { sql?: string; bindings?: unknown[]; response?: unknown; context?: unknown }) {
    if (!obj.sql) throw new Error('The query is empty');
    if (!connection) throw new Error('No connection provided');

    const statement = connection.query(obj.sql);
    const bindings = this._formatBindings(obj.bindings);

    // A statement that returns rows (select, pragma, … returning).
    if (statement.columnNames.length > 0) {
      const rows = statement.all(...bindings) as Record<string, unknown>[];
      const instants = statement.columnNames.filter(isAuditInstant);
      if (instants.length) for (const row of rows) for (const name of instants) row[name] = sqliteInstant(row[name]);
      obj.response = rows;
      return obj;
    }

    const response = statement.run(...bindings);
    obj.response = response;
    obj.context = { lastID: response.lastInsertRowid, changes: response.changes };
    return obj;
  }
}

Object.assign(BunSQLite.prototype, { driverName: 'bun:sqlite' });

/** Pass as Knex's `client`. */
export const BunSQLiteClient = BunSQLite as unknown as typeof Knex.Client;
