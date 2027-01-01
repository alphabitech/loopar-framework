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

test("the designer opens what the file says, also when its record is older and the entity was never used", async () => {
  await t.run(async () => {
    const old = [{ element: "input", data: { name: "name", label: "Name" } }, { element: "input", data: { name: "old_field", label: "Old" } }];
    await loopar.db.setValue("Entity", "doc_structure", JSON.stringify(old), "Probe Def");
    const { "Probe Def": _, ...others } = fileManage.getConfigFile("definitions") || {};
    await fileManage.setConfigFile("definitions", others);
    resetDefinitionSync();

    const entity = await loopar.getDocument("Entity", "Probe Def");
    const shown = JSON.stringify(parseStructure(entity.doc_structure));
    assert.ok(shown.includes('"summary"') && !shown.includes('"old_field"'), "the file's structure");
    await entity.save();
    assert.doesNotMatch(fs.readFileSync(base + DEFINITION_SUFFIX, "utf8"), /old_field/, "saving it doesn't bring the old one back");
  });
});

test("a designer left open while the file changed can't save over it", async () => {
  await t.run(async () => {
    const edit = (change) => {
      const definition = readDefinition(base);
      writeDefinition(base, change({ ...definition, doc_structure: parseStructure(definition.doc_structure) }));
      const later = new Date(Date.now() + Math.random() * 1e6);
      fs.utimesSync(base + DEFINITION_SUFFIX, later, later);
      return fs.readFileSync(base + DEFINITION_SUFFIX, "utf8");
    };
    // The form as its browser holds it: every value and the version it was opened with.
    const open = async () => {
      const entity = await loopar.getDocument("Entity", "Probe Def");
      return { ...await entity.values(), ...entity.versionStamp() };
    };
    const save = async (form) => (await loopar.getDocument("Entity", "Probe Def", form)).save();

    let form = await open();
    let source = edit((d) => ({ ...d, doc_structure: [...d.doc_structure, { element: "input", data: { name: "pulled", label: "Pulled" } }] }));
    await assert.rejects(() => save(form), /was changed after it was opened/);
    assert.equal(fs.readFileSync(base + DEFINITION_SUFFIX, "utf8"), source, "a field that came with a git pull stays");

    form = await open();
    source = edit((d) => ({ ...d, title_fields: "title", read_only: 1 }));
    await assert.rejects(() => save(form), /was changed after it was opened/);
    assert.equal(fs.readFileSync(base + DEFINITION_SUFFIX, "utf8"), source, "so does any other setting");

    form = await open();
    assert.equal(form.title_fields, "title");
    assert.equal(Number(form.read_only), 1);
    await save(form);
    assert.match(fs.readFileSync(base + DEFINITION_SUFFIX, "utf8"), /read_only: 1/, "opened again, it saves");
  });
});

test("a changed definition of Entity itself is applied once (applying it loads Entity documents)", async () => {
  await t.run(async () => {
    const state = fileManage.getConfigFile("definitions") || {};
    await fileManage.setConfigFile("definitions", { ...state, Entity: "def:an older definition" });
    resetDefinitionSync();

    const entity = await Promise.race([
      loopar.getDocument("Entity", "Probe Def"),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("the apply never ended")), 20000)),
    ]);
    assert.equal(entity.name, "Probe Def");
    assert.notEqual((fileManage.getConfigFile("definitions") || {}).Entity, "def:an older definition");
  });
});
