import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loopar, fileManage, PermissionManager } from "loopar";
import { bootTestTenant } from "loopar/testing";

/*
 * The designer's "Code" tab over the Entity controller: reads a document's
 * source files and writes its client ones (core/document/entity-code.ts).
 */
let t;
let Controller;
before(async () => {
  t = await bootTestTenant({ entities: { "Probe Code": { fields: [{ name: "title" }] } } });
  Controller = await t.run(() => fileManage.importClass(path.join(loopar.getRef("Entity").__ROOT__, "entity-controller")));
});
after(async () => { await t?.teardown(); });

const ACTIONS = { code: "actionCode", codeTypes: "actionCodeTypes", saveCode: "actionSaveCode", applyCode: "actionApplyCode" };
const call = (action: keyof typeof ACTIONS, name: string, body = {}) => {
  const c = new Controller({ document: "Entity", action, name, method: "POST", query: { name }, body, data: body });
  return c[ACTIONS[action]]();
};

test("the form of an entity is created and read back", () => t.run(async () => {
  const { files } = await call("code", "Probe Code");
  const form = files.find((f) => f.group === "form");
  assert.equal(form.exists, false);
  assert.ok(files.some((f) => f.file === "probe-code.def.ts" && !f.editable));

  const saved = await call("saveCode", "Probe Code", { file: form.file, content: form.content, hash: "" });
  assert.equal(saved.created, true);
  const file = path.join(loopar.pathRoot, loopar.getRef("Probe Code").__ROOT__, form.file);
  assert.equal(fs.readFileSync(file, "utf8"), form.content);
  assert.equal((await call("code", "Probe Code")).files.find((f) => f.group === "form").exists, true);
}));

test("an unknown document or file is refused", () => t.run(async () => {
  await assert.rejects(async () => call("code", "No Such Thing"));
  await assert.rejects(async () => call("saveCode", "Probe Code", { file: "../../x.tsx", content: "", hash: "" }));
}));

test("the types of a client file are read for that document only", () => t.run(async () => {
  const { folder } = await call("code", "Probe Code");
  const content = "import type definition from '../probe-code.def.ts';";
  const { files } = await call("codeTypes", "Probe Code", { file: `${folder}/client/probe-code-form.tsx`, content });
  assert.ok(files.some((f) => f.path === `${folder}/probe-code.def.ts`));
  for (const file of [`${folder}/client/../../x.tsx`, "apps/loopar/x.tsx", undefined]) {
    await assert.rejects(async () => call("codeTypes", "Probe Code", { file, content }));
  }
}));

test("a document of the app says it is source, whatever its own flags; a site's record doesn't", () => t.run(async () => {
  const entity = await (await loopar.getDocument("Entity", "Probe Code")).__meta__();
  assert.equal(entity.Entity.is_source, true);
  const record = await (await loopar.newDocument("Probe Code", { name: "one" })).__meta__();
  assert.equal(record.Entity.is_source, undefined);
}));

test("reading and writing code are restricted actions: no wildcard reaches them", () => t.run(async () => {
  for (const action of Object.keys(ACTIONS)) assert.ok(PermissionManager.isRestricted("Entity", action), action);
}));
