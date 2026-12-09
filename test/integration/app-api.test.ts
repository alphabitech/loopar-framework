import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";

/*
 * loopar.api(entity): what an entity exposes to other apps — the exports of
 * `<entity>.api.js` in its folder — found by the entity's name.
 * (erp's own apis: apps/erp/test/app-api.test.ts.)
 */

let t;
before(async () => {
  t = await bootTestTenant({
    entities: {
      "Probe Account": {
        fields: [{ name: "label" }],
        files: {
          "probe-account.api.js": [
            'import { loopar } from "loopar";',
            "export async function createAccount(label) {",
            "  const doc = await loopar.newDocument(\"Probe Account\", { name: label.toLowerCase(), label });",
            "  await doc.save();",
            "  return doc.name;",
            "}",
            "export const labelOf = (name) => loopar.db.getValue(\"Probe Account\", \"label\", name);",
          ].join("\n"),
        },
      },
      "Probe Plain": { fields: [] },
    },
  });
});
after(async () => { await t?.teardown(); });

test("an entity's api is reached by its name, whatever its app or module", async () => {
  await t.run(async () => {
    const { createAccount, labelOf } = await loopar.api("Probe Account");
    const name = await createAccount("Acme");
    assert.equal(await labelOf(name), "Acme");
    assert.equal(await loopar.api("Probe Account"), await loopar.api("Probe Account"), "the module is loaded once");
  });
});

test("an entity without an api, or one that is not in the workspace, answers 404", async () => {
  await t.run(async () => {
    await assert.rejects(() => loopar.api("Probe Plain"), (e: any) => e.code === 404 && /exposes no api/.test(e.message));
    await assert.rejects(() => loopar.api("No Such Entity"), (e: any) => e.code === 404 && /not available/.test(e.message));
  });
});
