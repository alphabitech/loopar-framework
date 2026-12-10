import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { COLUMN_FORMATS, COLUMN_FORMAT, elementsDict, resolveColumnFormatKey } from "../../packages/loopar/core/global/element-definition.ts";
import { ELEMENT_FORMAT, FORMAT_ALIAS, FORMAT_KIND } from "../../packages/loopar/core/global/definition-values.ts";
import {
  definitionSource, readDefinition, writeDefinition, structureHash, DEFINITION_SUFFIX,
} from "../../packages/loopar/core/global/definition-file.ts";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "loopar-def-"));

test("FORMAT_KIND names every column format, and nothing else", () => {
  assert.deepEqual(Object.keys(FORMAT_KIND).sort(), Object.keys(COLUMN_FORMATS).sort());
});

test("FORMAT_ALIAS holds the aliases that aren't formats themselves", () => {
  const aliases = Object.fromEntries(Object.entries(COLUMN_FORMAT).filter(([k]) => !COLUMN_FORMATS[k]));
  assert.deepEqual(FORMAT_ALIAS, aliases);
});

test("ELEMENT_FORMAT is each writable element's default format", () => {
  const writable = Object.keys(elementsDict).filter((e) => elementsDict[e].def.isWritable && !elementsDict[e].def.app);
  assert.deepEqual(Object.keys(ELEMENT_FORMAT).sort(), writable.sort());
  for (const element of writable) {
    assert.equal(ELEMENT_FORMAT[element], resolveColumnFormatKey({ element, data: {} }), element);
  }
});

const sample = {
  name: "Probe Def",
  module: "probe",
  is_single: 0,
  __ENTITY__: "Entity",
  doc_structure: JSON.stringify([
    { node: "a", element: "row", data: {}, elements: [
      { node: "b", element: "input", data: { name: "title", label: "Title", required: 1 } },
      { node: "c", element: "select", data: { name: "kind", options: "A:First\nB:Second", "data-x": "one\n`${x}`\\" } },
    ] },
  ]),
};

test("the source names elements by their global constants and keeps multi-line text readable", () => {
  const source = definitionSource(sample);
  assert.match(source, /export default defineEntity\(\{/);
  assert.match(source, /element: ROW/);
  assert.match(source, /element: INPUT/);
  assert.match(source, /options: `A:First\nB:Second`/);
  assert.doesNotMatch(source, /import /);
});

test("written and read back, a definition is what was written (doc_structure as JSON, like a .json)", () => {
  const base = path.join(tmp(), "probe-def");
  writeDefinition(base, sample);
  assert.ok(fs.existsSync(base + DEFINITION_SUFFIX));
  const read = readDefinition(base);
  const { __DEF_HASH__, ...data } = read;
  assert.equal(typeof data.doc_structure, "string");
  assert.deepEqual(JSON.parse(data.doc_structure), JSON.parse(sample.doc_structure));
  assert.deepEqual({ ...data, doc_structure: null }, { ...sample, doc_structure: null });
  assert.equal(__DEF_HASH__, structureHash(sample.doc_structure));
});

test("an edited file is read again (no module cache)", () => {
  const base = path.join(tmp(), "probe-def");
  writeDefinition(base, sample);
  const before = readDefinition(base);
  const file = base + DEFINITION_SUFFIX;
  const edited = fs.readFileSync(file, "utf8").replace('label: "Title"', 'label: "Heading"');
  fs.writeFileSync(file, edited);
  const future = new Date(Date.now() + 2000);
  fs.utimesSync(file, future, future);
  const after = readDefinition(base);
  assert.match(after.doc_structure, /"Heading"/);
  assert.notEqual(after.__DEF_HASH__, before.__DEF_HASH__);
});

test("type annotations added by hand to the definition are tolerated", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "typed.def.ts"), 'export default defineEntity({ name: "Typed" as string, doc_structure: [] });\n');
  assert.equal(readDefinition(path.join(dir, "typed")).name, "Typed");
});

test("a definition is data: written next to its model, it still imports nothing", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "probe-def.ts"), "export default class ProbeDef {}\n");
  writeDefinition(path.join(dir, "probe-def"), sample);
  const source = fs.readFileSync(path.join(dir, "probe-def.def.ts"), "utf8");
  assert.doesNotMatch(source, /import |LooparDocuments|declare /);
  assert.match(source, /^export default defineEntity\(/m);
});

test("a source without the definition's export is refused", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "bare.def.ts"), '({ name: "Bare" });\n');
  assert.throws(() => readDefinition(path.join(dir, "bare")), /export default defineEntity/);
});

test("the structure hash ignores key order", () => {
  assert.equal(
    structureHash([{ element: "input", data: { name: "a", label: "A" } }]),
    structureHash(JSON.stringify([{ data: { label: "A", name: "a" }, element: "input" }])),
  );
});
