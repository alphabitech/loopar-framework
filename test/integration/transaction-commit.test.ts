import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";

/*
 * A COMMIT that fails must reach whoever opened the transaction: Knex resolves
 * trx.commit() anyway, and the save looked done with nothing stored.
 */

let t;
before(async () => { t = await bootTestTenant(); });
after(async () => { await t?.teardown(); });

/** Leaves the open transaction in a state its COMMIT can't succeed from. */
async function spoil() {
  const trx = loopar.db.qx();
  if (loopar.db.isPostgresLike) await trx.raw("select 1/0").catch(() => {});
  else await trx.raw("ROLLBACK");   // SQLite: "cannot commit - no transaction is active"
}

test("a failed commit rejects, and the after-save events are dropped", () => t.run(async () => {
  let events = 0;
  const { KnexORM } = await import("db-env");
  const onSaved = () => { events++; };
  KnexORM.on("afterCreate", onSaved);
  try {
    await assert.rejects(loopar.db.withTransaction(async () => {
      await loopar.db.insertRow("Role", { name: "Lost Role", app: "loopar" });
      await spoil();
    }));
  } finally { KnexORM.off("afterCreate", onSaved); }
  assert.equal(events, 0);
  assert.equal(await loopar.db.count("Role", { name: "Lost Role" }), 0);
  assert.equal(loopar.db.transaction, null, "nothing left open");
}));

test("the connection keeps working afterwards", () => t.run(async () => {
  await loopar.db.withTransaction(() => loopar.db.insertRow("Role", { name: "Kept Role", app: "loopar" }));
  assert.equal(await loopar.db.count("Role", { name: "Kept Role" }), 1);
}));
