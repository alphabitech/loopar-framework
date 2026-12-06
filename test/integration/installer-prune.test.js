import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loopar, fileManage } from "loopar";
import { bootTestTenant } from "loopar/testing.js";

/**
 * An app update removes the structure the app no longer ships: entities,
 * builder documents and modules of the app that are neither in its
 * installer.json nor on disk. What it still ships, and other apps'
 * structure, stays.
 */
let t;
const root = process.cwd();

before(async () => {
  t = await bootTestTenant({ entities: { "Probe Plan": { fields: [{ name: "price", format: "decimal" }] }, "Probe Member": { fields: [] } } });
});
after(async () => { await t?.teardown(); });

const exists = (entity, name) => loopar.db.count(entity, { name });
const installer = async () => new (await import(path.join(root, "apps", t.app, "installer.js"))).default({ app_name: t.app });

test("an update removes entities, pages and modules the app no longer ships", async () => {
  await t.run(async () => {
    const q = () => loopar.db.qx();
    // What an older version of the app left in the tenant (no files, not in installer.json).
    await q()("Module").insert({ name: "probe-legacy", app_name: t.app, description: "Legacy", __document_status__: 1 });
    await q()("Entity").insert({ name: "Probe Old Charge", module: t.app, doc_structure: "[]", __document_status__: 1 });
    await q()("Entity").insert({ name: "Probe Old Sale", module: "probe-legacy", doc_structure: "[]", __document_status__: 1 });
    await q()("Page Builder").insert({ name: "Probe Old Desk", module: "probe-legacy", doc_structure: "[]", __document_status__: 1 });
    // Another app's structure is never touched.
    await q()("Entity").insert({ name: "Other Leftover", module: "core", doc_structure: "[]", __document_status__: 1 });

    await (await installer()).install(true);

    assert.equal(await exists("Entity", "Probe Old Charge"), 0);
    assert.equal(await exists("Entity", "Probe Old Sale"), 0);
    assert.equal(await exists("Page Builder", "Probe Old Desk"), 0);
    assert.equal(await exists("Module", "probe-legacy"), 0, "an emptied module the app no longer ships goes too");

    for (const name of ["Probe Plan", "Probe Member"]) assert.equal(await exists("Entity", name), 1, `${name} stays`);
    assert.equal(await exists("Module", t.app), 1);
    assert.equal(await exists("Entity", "Other Leftover"), 1, "other apps' records stay");
  });
});

test("a fresh install removes nothing; a second update is a no-op", async () => {
  await t.run(async () => {
    const model = await installer();
    const appData = await fileManage.getConfigFile("installer", loopar.makePath("apps", t.app));
    assert.deepEqual(await model.pruneRemoved(appData), []);
  });
});
