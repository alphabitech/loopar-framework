'use strict';

/**
 * Server-level connections: the handle used for DDL on databases that may not
 * exist yet (CREATE / DROP DATABASE), and the install wizard's connection test.
 * They never target the tenant's own database.
 */
import path from "node:path";
import knex from "knex";
import "./safe-schema.ts";
import type { DbConfig } from "../../types.ts";
import { BunPostgresClient } from "./bun-postgres-client.ts";

export const DEFAULT_PORTS = { mysql: 3306, mariadb: 3306, postgres: 5432, mssql: 1433 };

/**
 * Drivers Loopar doesn't install: SQL Server's and Oracle's bring dozens of
 * packages few servers need. Whoever runs on one of them adds its driver.
 */
const EXTRA_DRIVERS = { tedious: "SQL Server", oracledb: "Oracle" };

/** Throws, saying how to install it, when `client` is a driver that isn't there. */
export function requireDriver(client: unknown) {
  const engine = typeof client === "string" ? EXTRA_DRIVERS[client] : null;
  if (!engine) return;
  try {
    // From where Knex loads it.
    Bun.resolveSync(client as string, path.dirname(Bun.resolveSync("knex", import.meta.dir)));
  } catch {
    throw new Error(`${engine} needs the "${client}" package, which Loopar doesn't install: run \`bun add ${client}\` in the project folder.`);
  }
}

const isSQLite = (dialect) => /sqlite/i.test(dialect || "");

/** knex options for a server-level connection of `config` ({ dialect, connection }). */
export function serverConnectionOptions(config: DbConfig = {}) {
  const dialect = config.dialect || "";
  const connection = { ...(config.connection || {}) };
  if (!connection.port && DEFAULT_PORTS[dialect]) connection.port = DEFAULT_PORTS[dialect];

  let client;
  if (/mysql|mariadb/i.test(dialect)) {
    client = "mysql2";
    // mysql2 doesn't require `database` for CREATE DATABASE — leave it.
  } else if (/postgres|cockroach|redshift/i.test(dialect)) {
    client = BunPostgresClient;
    // PG always wants a DB to connect to: the maintenance DB.
    connection.database = "postgres";
  } else if (/mssql|sqlserver|tedious/i.test(dialect)) {
    client = "tedious";
    connection.database = "master";
  } else if (/oracle/i.test(dialect)) {
    client = "oracledb";
  } else {
    client = dialect;
  }

  requireDriver(client);
  return { client, connection, pool: { min: 0, max: 2 } };
}

/**
 * Can `config` reach its database server? Opens a throwaway connection, runs
 * one query and closes it. Nothing is persisted. SQLite is a local file, so
 * it always can.
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export async function testServerConnection(config: DbConfig = {}) {
  if (isSQLite(config.dialect)) return { ok: true };
  if (!config.dialect) return { ok: false, error: "No database engine selected." };

  let probe;
  try {
    probe = knex({
      ...serverConnectionOptions(config),
      acquireConnectionTimeout: 10_000,
    });
    await probe.raw(/oracle/i.test(config.dialect) ? "SELECT 1 FROM DUAL" : "SELECT 1");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || String(e) };
  } finally {
    await probe?.destroy().catch(() => {});
  }
}
