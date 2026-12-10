import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loopar, fileManage } from "loopar";
import { resetDefinitionSync } from "loopar/core/document/definition-sync";
import { bootTestTenant } from "loopar/testing";
import { readDefinition, writeDefinition, parseStructure, DEFINITION_SUFFIX } from "loopar/core/global/definition-file";

/*
 * Entities defined as code (<entity>.def.ts): the file is the source. Loopar
 * reads it instead of a .json, the designer writes it, and a tenant applies
 * it (table and record) the first time it uses the entity after it changed.
 */

let t;
let base;
before(async () => {
  t = await bootTestTenant({ entities: { "Probe Def": { fields: [{ name: "title" }] } } });
  base = path.join(loopar.pathRoot, "apps", t.app, "modules", t.app, "entities", "probe-def", "probe-def");
});
after(async () => { await t?.teardown(); });

const columns = async () => [...(await loopar.db.getTableColumns("Probe Def")).values()].map((c) => c.name);

test("an entity defined as code is read from its .def.ts", async () => {
  await t.run(async () => {
    await loopar.buildRefs();
    assert.ok(loopar.getRef("Probe Def"), "the ref comes from the .def.ts");
    await (await loopar.newDocument("Probe Def", { name: "one", title: "First" })).save();
    const doc = await loopar.getDocument("Probe Def", "one");
    assert.equal(doc.title, "First");
  });
});

test("a definition edited by hand is applied on the next use: column, record and refs", async () => {
  await t.run(async () => {
    const definition = readDefinition(base);
    const structure = parseStructure(definition.doc_structure);
    structure.push({ element: "input", data: { name: "notes", label: "Notes" } });
    writeDefinition(base, { ...definition, doc_structure: structure });
    const later = new Date(Date.now() + 2000);
    fs.utimesSync(base + DEFINITION_SUFFIX, later, later);

    assert.ok(!(await columns()).includes("notes"));
    await (await loopar.newDocument("Probe Def", { name: "two", title: "Second", notes: "kept" })).save();

    assert.ok((await columns()).includes("notes"), "the table got the new column");
    assert.equal((await loopar.getDocument("Probe Def", "two")).notes, "kept");
    const applied = parseStructure(await loopar.db.getValue("Entity", "doc_structure", "Probe Def"));
    assert.ok(JSON.stringify(applied).includes('"notes"'), "the entity record holds the applied structure");
    assert.ok(loopar.getRef("Probe Def").__FIELDS__.includes("notes"), "the refs were read again");
  });
});

test("the designer writes the .def.ts, never a .json", async () => {
  await t.run(async () => {
    const entity = await loopar.getDocument("Entity", "Probe Def");
    const structure = parseStructure(entity.doc_structure);
    structure.push({ element: "textarea", data: { name: "summary", label: "Summary" } });
    entity.doc_structure = JSON.stringify(structure);
    await entity.save();

    assert.ok(!fs.existsSync(`${base}.json`));
    const source = fs.readFileSync(base + DEFINITION_SUFFIX, "utf8");
    assert.match(source, /element: TEXTAREA/);
    assert.match(source, /name: "summary"/);
    assert.ok((await columns()).includes("summary"));
  });
});

test("a changed definition of Entity itself is applied once (applying it loads Entity documents)", async () => {
  await t.run(async () => {
    const state = fileManage.getConfigFile("definitions") || {};
    await fileManage.setConfigFile("definitions", { ...state, Entity: "an older definition" });
    resetDefinitionSync();

    const entity = await Promise.race([
      loopar.getDocument("Entity", "Probe Def"),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("the apply never ended")), 20000)),
    ]);
    assert.equal(entity.name, "Probe Def");
    assert.notEqual((fileManage.getConfigFile("definitions") || {}).Entity, "an older definition");
  });
});
