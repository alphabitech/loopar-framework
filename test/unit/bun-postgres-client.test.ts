import { test, expect, describe, afterAll } from "bun:test";
import knex from "knex";
import { BunPostgresClient } from "db-env/bun-postgres";

// The Bun.SQL client under Knex, on a real server:
// LOOPAR_TEST_PG='{"host":…,"port":…,"user":…,"password":…}'
const pg = process.env.LOOPAR_TEST_PG ? JSON.parse(process.env.LOOPAR_TEST_PG) : null;

describe.skipIf(!pg)("Bun.SQL under Knex (Postgres)", () => {
  const db = pg && knex({ client: BunPostgresClient as any, connection: { ...pg, database: "postgres" }, pool: { min: 0, max: 2 } });
  afterAll(async () => { await db?.schema.dropTableIfExists("bpc_probe"); await db?.destroy(); });

  test("json, arrays, booleans, numbers and dates keep their values", async () => {
    await db.schema.dropTableIfExists("bpc_probe");
    await db.schema.createTable("bpc_probe", (t: any) => {
      t.increments("id"); t.boolean("flag"); t.integer("qty"); t.decimal("price", 10, 2);
      t.jsonb("meta"); t.json("raw"); t.text("note"); t.specificType("tags", "text[]");
      t.timestamp("seen_at"); t.date("day");
    });
    const when = new Date("2026-01-02T03:04:05Z");
    await db("bpc_probe").insert([
      { flag: 0, qty: "7", price: 0.75, meta: JSON.stringify({ a: 1 }), raw: [1, 2], note: '{"x":1}', tags: ["a", 'q"x', null], seen_at: when, day: "2026-12-11" },
      { flag: true, qty: 3, price: "12.5", meta: { b: [true] }, raw: '"s"', note: "plain", tags: [], seen_at: null, day: null },
    ]);
    await db("bpc_probe").where({ qty: 3 }).update({ meta: '{"c":2}', flag: false });
    const rows = await db("bpc_probe").orderBy("id");
    expect(rows[0]).toMatchObject({ flag: false, qty: 7, meta: { a: 1 }, raw: [1, 2], note: '{"x":1}', tags: ["a", 'q"x', null] });
    expect(Number(rows[0].price)).toBe(0.75);
    expect(new Date(rows[0].seen_at).getTime()).toBe(when.getTime());
    // A zone-less date reads as that day here, as pg did (not UTC midnight).
    expect([rows[0].day.getFullYear(), rows[0].day.getMonth() + 1, rows[0].day.getDate()]).toEqual([2026, 12, 11]);
    expect(rows[1]).toMatchObject({ flag: false, qty: 3, meta: { c: 2 }, raw: "s", note: "plain", tags: [], seen_at: null });
  });

  test("a select * keeps working inside a transaction after the table changes", async () => {
    await db.transaction(async (trx: any) => { await trx("bpc_probe").where({ qty: 7 }); });
    await db.schema.alterTable("bpc_probe", (t: any) => { t.text("later"); });
    const rows = await db.transaction(async (trx: any) => trx("bpc_probe").where({ qty: 7 }));
    expect(rows[0]).toHaveProperty("later", null);
  });

  test("a timed-out query is cancelled on the server", async () => {
    const t0 = Date.now();
    const error = await db.raw("select pg_sleep(5)").timeout(300, { cancel: true }).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect(Date.now() - t0).toBeLessThan(3000);
    // The connection is usable afterwards.
    expect((await db.raw("select 1 as one")).rows[0].one).toBe(1);
  });
});
