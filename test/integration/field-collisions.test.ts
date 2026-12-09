import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";

/*
 * Each field of a document is two properties of the instance: `<field>` (its
 * value) and `get<Field>` (its DynamicField). An instance property hides a
 * class member of the same name, so the document refuses to load when a
 * field would hide a method of its model (or of BaseDocument), naming both.
 */

const model = (className?, body?) => [
  'import { BaseDocument } from "loopar";',
  `export default class ${className} extends BaseDocument {`,
  body,
  "}",
].join("\n");

let t;
before(async () => {
  t = await bootTestTenant({
    entities: {
      "Probe Secret": {
        fields: [{ name: "secret_code" }],
        files: { "probe-secret.js": model("ProbeSecret", '  getSecretCode() { return "from the method"; }') },
      },
      "Probe Saver": {
        fields: [{ name: "save" }],
      },
      "Probe Fallback": {
        fields: [{ name: "flag" }],
        files: { "probe-fallback.js": model("ProbeFallback", '  get flag() { return "fallback"; }') },
      },
      "Probe Plain Model": {
        fields: [{ name: "code" }],
        files: { "probe-plain-model.js": model("ProbePlainModel", '  resolveCode() { return this.code; }') },
      },
    },
  });
});
after(async () => { await t?.teardown(); });

test("a field whose get<Field> would hide a model method is refused at load", async () => {
  await t.run(async () => {
    await assert.rejects(loopar.newDocument("Probe Secret", { name: "a" }),
      /"secret_code" of Probe Secret defines "getSecretCode".*method ProbeSecret\.getSecretCode/s);
  });
});

test("a field named like a method of BaseDocument is refused", async () => {
  await t.run(async () => {
    await assert.rejects(loopar.newDocument("Probe Saver", { name: "a" }), /"save" of Probe Saver hides the method .*\.save/);
  });
});

test("a field over a model accessor keeps working: the field's value wins", async () => {
  await t.run(async () => {
    const doc = await loopar.newDocument("Probe Fallback", { name: "a", flag: "stored" });
    assert.equal(doc.flag, "stored");
  });
});

test("fields and methods with their own names load as before", async () => {
  await t.run(async () => {
    const doc = await loopar.newDocument("Probe Plain Model", { name: "a", code: "X1" });
    assert.equal(doc.resolveCode(), "X1");
    assert.equal(doc.getCode.value, "X1");
  });
});
