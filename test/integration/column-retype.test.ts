import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { readDefinition, writeDefinition, parseStructure, DEFINITION_SUFFIX } from "loopar/core/global/definition-file";

/*
 * A text column that becomes int keeps its values: whole numbers written with
 * a zero fraction ("2.0") are whole numbers; anything else stops the change.
 */

let t;
before(async () => {
  t = await bootTestTenant({ entities: { "Retype Probe": { fields: [{ name: "count" }, { name: "level" }] } } });
});
after(async () => { await t?.teardown(); });

const base = () => path.join(loopar.pathRoot, "apps", t.app, "modules", t.app, "entities", "retype-probe", "retype-probe");

/** Gives `field` the int format in the definition file, as an edit by hand would. */
function toInt(field) {
  const definition = readDefinition(base());
  const structure = parseStructure(definition.doc_structure);
  const walk = (nodes) => nodes.forEach((n) => { if (n.data?.name === field) n.data.format = "int"; walk(n.elements || []); });
  walk(structure);
  writeDefinition(base(), { ...definition, doc_structure: structure });
  const later = new Date(Date.now() + 2000);
  fs.utimesSync(base() + DEFINITION_SUFFIX, later, later);
}

const columnType = async (name) => String((await loopar.db.getTableColumns("Retype Probe")).get(name)?.type || "").toLowerCase();

test("a whole number written as 2.0 survives its column becoming int", async () => {
  await t.run(async () => {
    await (await loopar.newDocument("Retype Probe", { name: "a", count: "2.0", level: "x" })).save();
    await (await loopar.newDocument("Retype Probe", { name: "b", count: "3", level: "y" })).save();

    toInt("count");
    await loopar.getDocument("Retype Probe", "a");

    assert.match(await columnType("count"), /int/);
    assert.equal(Number((await loopar.getDocument("Retype Probe", "a")).count), 2);
    assert.equal(Number((await loopar.getDocument("Retype Probe", "b")).count), 3);
  });
});

test("a value that isn't a whole number stops the change and says which", async () => {
  await t.run(async () => {
    await loopar.db.setValue("Retype Probe", "level", "2.5", "a");
    toInt("level");
    await assert.rejects(loopar.getDocument("Retype Probe", "a"), /"2\.5".* not a whole number/);
    assert.doesNotMatch(await columnType("level"), /int/);
  });
});
