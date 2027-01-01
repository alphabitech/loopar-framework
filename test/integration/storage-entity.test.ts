/* `is_storage`: an entity that is only a table, for other entities (or code) to keep their data in. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loopar, PermissionManager } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { ActionScanner } from "../../packages/loopar/core/auth/ActionScanner.ts";
import { parseStructure } from "../../packages/loopar/core/global/definition-file.ts";
import Router from "../../packages/loopar/core/server/router/router.ts";
import { deskKind } from "../../packages/loopar/core/document/desk-destinations.ts";

const S = "Probe Store";
let t;
before(async () => {
  t = await bootTestTenant({
    entities: {
      [S]: { is_storage: 1, fields: [{ name: "payload", format: "jsonb" }] },
      "Probe Owner": { fields: [{ name: "title" }] },
    },
  });
});
after(async () => { await t?.teardown(); });

const entity = (name) => loopar.getDocument("Entity", name);

test("it has its table, and whoever owns the data reaches it with a query", () => t.run(async () => {
  await loopar.db.query(S).insert({ name: "a", payload: JSON.stringify({ n: 1 }) });
  const row = await loopar.db.query(S).where({ name: "a" }).first();
  assert.deepEqual(typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload, { n: 1 });
}));

test("loopar.db and the documents refuse it by its name", () => t.run(async () => {
  const { db } = loopar;
  for (const ask of [
    () => db.getValue(S, "payload", "a"), () => db.getDoc(S, "a"), () => db.getRow(S, "a"), () => db.getAll(S, ["name"]), () => db.getList(S), () => db.count(S, {}),
    () => db.setValue(S, "payload", "{}", "a"), () => db.insertRow(S, { name: "b" }), () => db.updateRow(S, "a", { payload: "{}" }), () => db.deleteRow(S, "a"), () => db.deleteWhere(S, { name: "a" }),
    () => loopar.getDocument(S, "a"), () => loopar.newDocument(S, { name: "b" }), () => loopar.deleteDocument(S, "a"),
  ]) await assert.rejects(ask, /Probe Store only stores/, String(ask));
  assert.equal((await db.query(S).select("name")).length, 1);
}));

test("it has no door: no grants, no actions, not in the desk, the Administrator included", () => t.run(async () => {
  for (const action of ["list", "view", "create", "update", "delete", "print"]) assert.equal(PermissionManager.can(S, action, "Administrator"), false, action);
  assert.ok(!(await ActionScanner.getAllActions()).some((a) => a.document === S));
  assert.equal(deskKind(loopar.getRef(S)), null);
  const ask = (document) => Router.prototype.makeController.call(
    { executeController: async () => "opened" }, { __params__: { document, action: "list" }, __ROUTE_MODE__: "rpc", __WORKSPACE_NAME__: "desk", method: "GET" }, {}, () => {});
  assert.equal(await ask("Probe Owner"), "opened");
  await assert.rejects(() => ask(S), /Probe Store not found/);
}));

test("its definition is still designed, without model nor controller", () => t.run(async () => {
  const doc = await entity(S);
  await doc.save();
  const files = fs.readdirSync(path.join(process.cwd(), loopar.getRef(S).__ROOT__));
  assert.deepEqual(files.filter((f) => /\.(ts|js)$/.test(f)), ["probe-store.def.ts"]);
}));

test("nothing links to it, and it is nothing else", () => t.run(async () => {
  const owner = await entity("Probe Owner");
  owner.doc_structure = JSON.stringify([...parseStructure(owner.doc_structure), { element: "connection", data: { name: "stored", label: "Stored", options: S } }]);
  await assert.rejects(() => owner.save(), /is a storage entity/);
  for (const flag of ["is_child", "is_virtual", "is_submittable"]) {
    const doc = await entity(S);
    doc[flag] = 1;
    await assert.rejects(() => doc.save(), /storage entity is only a table/, flag);
  }
}));
