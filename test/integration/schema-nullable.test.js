import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing.js";

/*
 * A field that stops being required: its column, created NOT NULL back when
 * it was, becomes nullable on the next update of its app — otherwise inserts
 * that leave it empty fail in the database. (erp's case, the POS walk-in
 * customer without email: apps/erp/test/schema-nullable.test.js.)
 */

let t;
const root = process.cwd();
const q = () => loopar.db.qx();
const notNull = async (table, column) =>
  !!(await q().raw(`PRAGMA table_info('${table}')`)).find((c) => c.name === column)?.notnull;

before(async () => {
  t = await bootTestTenant({
    entities: { "Probe Contact": { fields: [{ name: "contact_name", required: 1 }, { name: "email" }] } },
  });
});
after(async () => { await t?.teardown(); });

test("an update makes a no-longer-required column nullable", async () => {
  await t.run(async () => {
    // As an older version of the app left it: email NOT NULL.
    await q().schema.alterTable("Probe Contact", (table) => { table.string("email").notNullable().alter(); });
    assert.equal(await notNull("Probe Contact", "email"), true);

    const { default: Installer } = await import(path.join(root, "apps", t.app, "installer.js"));
    await new Installer({ app_name: t.app }).install(true);

    assert.equal(await notNull("Probe Contact", "email"), false, "email is nullable again");
    assert.equal(await notNull("Probe Contact", "name"), true, "name stays NOT NULL");

    await (await loopar.newDocument("Probe Contact", { name: "walk-in", contact_name: "Walk-in" })).save();
    assert.equal(await loopar.db.getValue("Probe Contact", "email", "walk-in"), null);
  });
});
