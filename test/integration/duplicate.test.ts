import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar, requestContext } from "loopar";
import { bootTestTenant } from "loopar/testing";

/*
 * "Duplicate" (core/document/duplicate.ts): `create?duplicate=<record>` opens
 * the new form with a record's values. Nothing is stored until it is saved.
 */

let t, BaseController;
const USER = "copier@example.com";

/** What the server answers to opening `entity`/create with that query, as `user`. */
const open = (entity, query, user = "Administrator") => t.run(() => requestContext.run(
  { ...requestContext.getStore(), req: ({ __authUserName__: user, headers: {}, cookies: {}, query } as any) },
  async () => {
    const url = { pathname: `/desk/${entity}/create`, search: "" };
    const controller = new BaseController({ document: entity, action: "create", method: "GET", query, dictUrl: url } as any);
    controller.response ??= {};
    return await controller.actionCreate() as Record<string, any>;
  },
));

before(async () => {
  t = await bootTestTenant({
    entities: {
      "Probe Row": {
        is_child: 1,
        fields: [
          { name: "label" },
          { name: "qty", format: "int" },
          { name: "origin", hidden: 1 },
          { name: "done", readonly: 1, default_value: "No" },
        ],
      },
      "Probe Base": { data_kind: "transaction", fields: [{ name: "title" }, { name: "token", hidden: 1 }] },
      "Probe Extra": {
        data_kind: "transaction",
        extends_entity: "Probe Base",
        extends_field: "base",
        fields: [{ name: "base", element: "connection", options: "Probe Base" }, { name: "grade" }],
      },
      "Probe Sheet": {
        data_kind: "transaction",
        fields: [
          { name: "title" },
          { name: "code", unique: 1 },
          { name: "token", hidden: 1 },
          { name: "payload", hidden: 1, on_duplicate: "copy" },
          { name: "status", element: "select", options: "Open\nPaid", default_value: "Open", on_duplicate: "skip" },
          { name: "locked", readonly: 1 },
          { name: "total", format: "decimal", write_policy: "readonly", on_duplicate: "copy" },
          { name: "secret", element: "password" },
          { name: "other", element: "connection", options: "Probe Sheet" },
          { name: "rows", element: "form_table", options: "Probe Row" },
        ],
      },
    },
  });
  ({ default: BaseController } = await import("../../packages/loopar/core/controller/base-controller.ts"));
  await t.run(async () => {
    await (await loopar.newDocument("Probe Sheet", { name: "A", title: "Linked" })).save();
    await (await loopar.newDocument("Probe Sheet", {
      name: "S1", title: "First", code: "C-1", token: "tok", payload: "{\"a\":1}", status: "Paid", locked: "x", total: 9, secret: "hush", other: "A",
      rows: [{ label: "one", qty: 1, origin: "SRC", done: "Yes" }, { label: "two", qty: 2 }],
    })).save();
  });
});
after(async () => { await t?.teardown(); });

test("the new form takes what the user could have typed, not what belongs to the record", async () => {
  const { data, isNew, name, linkTitles } = await open("Probe Sheet", { duplicate: "S1" });
  assert.equal(isNew, true);
  assert.ok(!name && !data.name, "the name is left for the new record");
  assert.equal(data.title, "First");
  assert.equal(data.other, "A");
  assert.ok(linkTitles, "linked records show their title");
  assert.equal(data.payload, "{\"a\":1}", "on_duplicate: copy");
  assert.equal(data.status, "Open", "on_duplicate: skip starts at the default");
  for (const field of ["code", "token", "locked", "secret"]) assert.ok(!data[field], field);
  assert.ok(!Number(data.total), "a field the user may not write is not copied, even with on_duplicate: copy");
});

test("child rows come as new rows, in order", async () => {
  const { data } = await open("Probe Sheet", { duplicate: "S1" });
  assert.deepEqual(data.rows.map((r) => [r.label, Number(r.qty), r.origin, r.done]), [["one", 1, "", "No"], ["two", 2, "", "No"]]);
  const stored = await t.run(() => loopar.db.getAll("Probe Row", ["name"], {}));
  for (const row of data.rows) {
    assert.ok(row.name && !stored.some((s) => s.name === row.name), "a name of its own");
    assert.equal(row.id, row.name, "identified as a row added in the form, which drops rows without id");
    assert.ok(!("parent_id" in row));
  }
});

test("nothing is stored until it is saved; the saved copy leaves the original alone", async () => {
  const count = () => t.run(() => loopar.db.count("Probe Sheet", {}));
  const before = await count();
  const { data } = await open("Probe Sheet", { duplicate: "S1" });
  assert.equal(await count(), before);

  await t.run(async () => {
    await (await loopar.newDocument("Probe Sheet", { ...data, name: "S2" })).save();
    const rowsOf = async (name) => (await (await loopar.getDocument("Probe Sheet", name)).rows).map((r) => r.label);
    assert.deepEqual(await rowsOf("S2"), ["one", "two"]);
    assert.deepEqual(await rowsOf("S1"), ["one", "two"]);
  });
});

test("a record that doesn't exist is a 404; one the user can't see is refused", async () => {
  await assert.rejects(open("Probe Sheet", { duplicate: "nope" }), (e: any) => Number(e.code) === 404);
  await assert.rejects(open("Probe Sheet", { duplicate: "S1" }, USER), (e: any) => Number(e.code) === 403);
});

test("an extension's form duplicates its base record and its own data", async () => {
  await t.run(async () => {
    await (await loopar.newDocument("Probe Base", { name: "B1", title: "Base one", token: "tok" })).save();
    await (await loopar.newDocument("Probe Extra", { name: "B1", base: "B1", grade: "A" })).save();
  });
  const { data, isNew } = await open("Probe Extra", { duplicate: "B1" });
  assert.equal(isNew, true);
  assert.deepEqual([data.probe_base__title, data.grade], ["Base one", "A"]);
  assert.ok(!data.probe_base__token && !data.base && !data.name);
});

test("a definition duplicates too: a new entity with the fields of another", async () => {
  const { data } = await open("Entity", { duplicate: "Probe Base" });
  assert.ok(!data.name);
  assert.match(data.doc_structure, /"name":"title"/);
});

test("the client learns where the entity is edited", async () => {
  const { Entity } = await open("Probe Sheet", {});
  assert.equal(Entity.built_with, "Entity");
});
