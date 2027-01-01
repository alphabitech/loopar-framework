/*
 * Singles: an entity's only record, one row of `Single` with its values as
 * JSON. On the three engines (see business-clock.test.ts for the variables):
 *   LOOPAR_TEST_DIALECT=postgres LOOPAR_TEST_PG='{…}' bun bin/test.ts test/integration/singles.test.ts
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loopar, evictTenantInstance, getOrCreateTenantInstance } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { backupsDir } from "../../packages/loopar/core/backup/engine.ts";

const S = "Probe Options";
let t;
before(async () => {
  t = await bootTestTenant({
    entities: {
      "Probe Color": { fields: [] },
      [S]: {
        is_single: 1,
        fields: [
          { name: "title" }, { name: "zip" }, { name: "port", format: "int" }, { name: "rate", format: "decimal" },
          { name: "active", element: "switch" }, { name: "api_key", element: "password" },
          { name: "starts_at", element: "date_time" }, { name: "extra", element: "metadata" },
          { name: "color", element: "connection", options: "Probe Color" },
        ],
      },
    },
  });
});
after(async () => { await t?.teardown(); });

const q = () => loopar.db.qx();
const row = async () => {
  const r = await q()("Single").where({ name: S }).first();
  return r && { ...r, data: typeof r.data === "string" ? JSON.parse(r.data) : r.data };
};

test("never saved: no values, and no error", () => t.run(async () => {
  assert.equal(await loopar.db.getValue(S, "port"), null);
  assert.equal(await loopar.db.singleValues(S), null);
  assert.equal(await loopar.db.count(S, {}), 0);
  assert.equal((await loopar.getDocument(S)).title, "");
}));

test("saving keeps one row with each value's type", () => t.run(async () => {
  const doc = await loopar.getDocument(S);
  Object.assign(doc, { title: "Shop", zip: "01902", port: "587", rate: "15.6", active: 1, api_key: "k-123", starts_at: "2026-12-31 18:22:00", extra: [{ name: "a", value: "1" }] });
  await doc.save();

  const { data, __version__ } = await row();
  assert.equal(Number(__version__), 1);
  assert.equal(data.port, 587);
  assert.equal(data.rate, 15.6);
  assert.equal(data.active, true);
  assert.equal(data.zip, "01902");
  assert.equal(data.starts_at, "2026-12-31 18:22:00");
  assert.deepEqual(data.extra, [{ name: "a", value: "1" }]);
  assert.ok(!("name" in data) && !("id" in data));
  assert.ok(loopar.isEncryptedSecret(data.api_key), "a secret is never stored in clear");

  const again = await loopar.getDocument(S);
  assert.equal(again.api_key, "k-123");
  assert.equal(again.active, 1);
  assert.equal(await loopar.db.count(S, {}), 1);
}));

test("getValue answers one value; setValue writes only that field", () => t.run(async () => {
  assert.equal(await loopar.db.getValue(S, "port"), 587);
  assert.deepEqual(await loopar.db.getValue(S, "active"), 1);

  const before = await row();
  await loopar.db.setValue(S, "port", "25");
  const after = await row();
  assert.deepEqual(after.data, { ...before.data, port: 25 });
  assert.equal(Number(after.__version__), Number(before.__version__) + 1);

  await loopar.db.setValue(S, "api_key", "k-456");
  assert.ok(loopar.isEncryptedSecret((await row()).data.api_key));
  assert.equal((await loopar.getDocument(S)).api_key, "k-456");

  await assert.rejects(() => loopar.db.setValue(S, "nope", 1), /has no field "nope"/);
  await assert.rejects(() => loopar.db.setValue(S, "color", "Ghost"), /does not exist/);
}));

test("of two documents opened at once, the second save is refused", () => t.run(async () => {
  const a = await loopar.getDocument(S), b = await loopar.getDocument(S);
  a.title = "From A"; await a.save();
  a.title = "From A again"; await a.save();
  b.title = "From B";
  await assert.rejects(() => b.save(), /was changed after it was opened/);
  assert.equal(await loopar.db.getValue(S, "title"), "From A again");
  assert.equal(typeof a.versionStamp().__version__, "number", "its form gets the version");
}));

test("a form opened before a change is refused; the one sent with the current version is saved", () => t.run(async () => {
  const { __version__ } = (await loopar.getDocument(S)).versionStamp() as Record<string, any>;
  await loopar.db.setValue(S, "port", 99);
  // What a form sends: every value as text, and the version it was loaded with.
  const sent = (version) => loopar.getDocument(S, null, { title: "Form", port: "100", active: "0", __version__: String(version) });
  await assert.rejects(async () => (await sent(__version__)).save(), /was changed after it was opened/);
  await (await sent(__version__ + 1)).save();
  const { data } = await row();
  assert.deepEqual([data.title, data.port, data.active], ["Form", 100, false]);
}));

test("the store isn't asked: the single is", () => t.run(async () => {
  await assert.rejects(() => loopar.db.getValue("Single", "data", S), /Single only stores/);
  await assert.rejects(() => loopar.db.setValue("Single", "data", "{}", S), /Single only stores/);
  await assert.rejects(() => loopar.getDocument("Single", S), /Single only stores/);
  assert.equal(typeof await loopar.db.getValue(S, "port"), "number");
}));

test("writes at the same time don't lose each other's fields", () => t.run(async () => {
  await Promise.all([["title", "T"], ["zip", "00001"], ["port", 1], ["rate", 2.5]].map(([f, v]) => loopar.db.detached(() => loopar.db.setValue(S, f, v))));
  const { title, zip, port, rate } = (await row()).data;
  assert.deepEqual({ title, zip, port, rate }, { title: "T", zip: "00001", port: 1, rate: 2.5 });
}));

test("SQL reaches inside the values", () => t.run(async () => {
  await loopar.db.setValue(S, "port", 587);
  const found = (op, n) => q()("Single").whereJsonPath("data", "$.port", op, n).pluck("name");
  assert.deepEqual(await found(">=", 500), [S]);
  assert.deepEqual(await found("<", 500), []);
}));

test("a link held by a single protects its record and follows its rename", () => t.run(async () => {
  await (await loopar.newDocument("Probe Color", { name: "Red" })).save();
  await loopar.db.setValue(S, "color", "Red");
  await assert.rejects(() => loopar.deleteDocument("Probe Color", "Red"), /connected to/);
  const { renameRecord } = await import("../../packages/loopar/core/document/record-rename.ts");
  await renameRecord("Probe Color", "Red", "Crimson");
  assert.equal(await loopar.db.getValue(S, "color"), "Crimson");
}));

test("a tenant with Document Single Values moves to Single when it boots", async () => {
  const OLD = "Document Single Values";
  let secret;
  await t.run(async () => {
    secret = (await row()).data.api_key;
    await q()("Single").where({ name: S }).delete();
    await q()("Entity").where({ name: "Single" }).update({ name: OLD });
    await q().schema.createTable(OLD, (tb) => { tb.increments("id"); tb.string("name").unique(); tb.string("document"); tb.string("field"); tb.text("value"); });
    const values = { name: "default", title: "Old", zip: "01902", port: "587", rate: "0.75", active: "1", api_key: secret, color: null, gone: "kept" };
    await q()(OLD).insert(Object.entries(values).map(([field, value]) => ({ name: `${S}-${field}`, document: S, field, value })));
    await q()(OLD).insert({ name: "Removed App-x", document: "Removed App", field: "x", value: "1" });
  });
  await evictTenantInstance(t.name);
  await getOrCreateTenantInstance(t.name);

  const dir = backupsDir(process.cwd(), t.name);
  try {
    await t.run(async () => {
      assert.equal(await q().schema.hasTable(OLD), false);
      assert.deepEqual((await row()).data, { title: "Old", zip: "01902", port: 587, rate: 0.75, active: true, api_key: secret, color: null, gone: "kept" });
      assert.deepEqual(await loopar.db.singleValues("Removed App"), { x: "1" }, "an app that isn't installed keeps its settings");
      assert.equal(await q()("Entity").where({ name: OLD }).first("id"), undefined);
      assert.ok(await q()("Entity").where({ name: "Single" }).first("id"));
      assert.ok(await loopar.db.getValue("Company", "company_name"), "what was in Single stays");
      assert.equal(loopar.__installed__, true);
    });
    const copy = fs.readdirSync(dir).filter((f) => f.startsWith("document-single-values-"));
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, copy[0]), "utf8")).length, 10, "the old rows were kept in a file");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
