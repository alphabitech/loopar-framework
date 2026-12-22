import { test, expect, describe } from "bun:test";
import knex from "knex";

/*
 * packages/db-env/database/core/knex/safe-schema.ts closes known Knex holes.
 *
 * First plain Knex, before that module loads: each test shows the hole is
 * still there. One that fails after a Knex upgrade means Knex fixed it: drop
 * its entry from safe-schema.ts and its tests here.
 */
const plain = (client: string) => {
  const Client = require(`knex/lib/dialects/${client}/index.js`);
  // No driver is needed to compile SQL.
  return knex({ client: class extends Client { _driver() { return {}; } } as any, connection: {}, useNullAsDefault: true } as any);
};
const pgdb = plain("postgres");
const lite = plain("better-sqlite3");
const mssql = plain("mssql");

const VALUE = "a'); drop table t; --";
const sqlOf = (b: any) => [].concat(b.toSQL()).map((s: any) => s.sql).join(";\n");
const enuSql = (db: any) => sqlOf(db.schema.createTable("t", (t: any) => { t.enu("kind", [VALUE]); }));
const jsonSql = (db: any) => sqlOf(db.schema.createTable("t", (t: any) => { t.json("j").defaultTo({ a: "it's" }); }));

describe("plain Knex still has the holes", () => {
  test("enu() values (CVE-2026-142190)", () => {
    expect(enuSql(lite)).toContain(VALUE);
    expect(enuSql(pgdb)).toContain(VALUE);
  });
  test("names in SQL Server's dropTableIfExists (CVE-2026-142191)", () => {
    expect(sqlOf(mssql.schema.dropTableIfExists("x'y"))).toContain("x'y");
  });
  test("an object as json default (#6509)", () => {
    expect(jsonSql(pgdb)).toContain(`'{"a":"it's"}'`);
  });
  test("a view's values go into its SQL (#6562)", () => {
    const sql = sqlOf(pgdb.schema.createView("v", (v: any) => { v.as(pgdb("t").where({ a: "inlined" })); }));
    expect(sql).toContain("inlined");
  });
});

describe("with db-env they are closed", () => {
  test("loading it", async () => { await import("db-env/bun-sqlite"); });

  test("enu() refuses a value with a quote or a backslash, and takes the rest", () => {
    for (const db of [lite, pgdb]) {
      expect(() => enuSql(db)).toThrow(/safe-schema/);
      expect(() => sqlOf(db.schema.createTable("t", (t: any) => { t.enum("kind", ["a\\"]); }))).toThrow(/safe-schema/);
      expect(sqlOf(db.schema.createTable("t", (t: any) => { t.enu("kind", ["open", "closed"]); }))).toContain("'open', 'closed'");
    }
  });
  test("names with a quote are refused, the rest work", () => {
    expect(() => mssql.schema.dropTableIfExists("x'y")).toThrow(/safe-schema/);
    expect(() => mssql.schema.dropViewIfExists("x'y")).toThrow(/safe-schema/);
    expect(() => pgdb.schema.refreshMaterializedView("x'y")).toThrow(/safe-schema/);
    expect(sqlOf(pgdb.schema.dropTableIfExists("Legacy Notes"))).toContain('"Legacy Notes"');
  });
  test("an object as json default is escaped", () => {
    for (const db of [lite, pgdb]) expect(jsonSql(db)).toContain(`'{"a":"it''s"}'`);
    expect(sqlOf(pgdb.schema.createTable("t", (t: any) => { t.timestamp("at").defaultTo(pgdb.fn.now()); }))).toContain("CURRENT_TIMESTAMP");
  });
  test("views are written with raw()", () => {
    expect(() => pgdb.schema.createView("v", () => {})).toThrow(/raw\(\)/);
    expect(() => pgdb.schema.createMaterializedView("v", () => {})).toThrow(/raw\(\)/);
  });
  test("SQLite connections have foreign keys off: a changed column keeps the rows that point to its table (#6614)", async () => {
    const { BunSQLiteClient } = await import("db-env/bun-sqlite");
    const db = knex({ client: BunSQLiteClient, connection: { filename: ":memory:" }, useNullAsDefault: true, pool: { min: 1, max: 1 } });
    try {
      expect(await db.raw("PRAGMA foreign_keys")).toEqual([{ foreign_keys: 0 }]);
      await db.raw("create table p (id integer primary key, a text)");
      await db.raw("create table c (id integer primary key, p_id integer references p(id) on delete cascade)");
      await db("p").insert({ id: 1, a: "x" });
      await db("c").insert({ id: 1, p_id: 1 });
      await db.transaction((trx) => trx.schema.alterTable("p", (t) => { t.string("a").notNullable().alter(); }));
      expect(await db("c")).toHaveLength(1);
    } finally { await db.destroy(); }
  });
});
