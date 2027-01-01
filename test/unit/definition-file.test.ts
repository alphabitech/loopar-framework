import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { COLUMN_FORMATS, elementsDict, resolveColumnFormatKey, dataInterface } from "../../packages/loopar/core/global/element-definition.ts";
import {
  definitionSource, readDefinition, writeDefinition, structureHash, DEFINITION_SUFFIX,
} from "../../packages/loopar/core/global/definition-file.ts";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "loopar-def-"));

test("every column format says how its value reads", () => {
  for (const [name, format] of Object.entries(COLUMN_FORMATS)) {
    assert.ok(["string", "numeric", "flag", "any"].includes(format.kind), name);
  }
});

test("every writable element declares an existing format, and a field without one gets it", () => {
  const writable = Object.keys(elementsDict).filter((e) => elementsDict[e].def.isWritable);
  for (const element of writable) {
    const { format } = elementsDict[element].def;
    assert.ok(COLUMN_FORMATS[format], `${element}: ${format}`);
    assert.equal(resolveColumnFormatKey({ element, data: {} }), format, element);
  }
  assert.equal(resolveColumnFormatKey({ element: "connection", data: { multiple: 1 } }), "text");
  assert.equal(resolveColumnFormatKey({ element: "input", data: { format: "Integer" } }), "int");
});

const check = (element, data, value) => dataInterface({ element, data: { name: "f", ...data } }, value).validate().valid;

test("a field is checked by its format's own validator", () => {
  assert.equal(check("input", { format: "email" }, "nope"), false);
  assert.equal(check("input", { format: "email" }, "a@b.co"), true);
  assert.equal(check("input", { format: "int" }, "1.5"), false);
  assert.equal(check("input", { format: "currency" }, "-0.75"), true);
  assert.equal(check("input", { format: "percent" }, "101"), false);
  assert.equal(check("date", {}, "not a date"), false);
  assert.equal(check("input", {}, "anything"), true);
});

test("an element that reads its value its own way isn't checked by its format", () => {
  assert.equal(check("checkbox", {}, true), true);
  assert.equal(check("select", { format: "int", options: "A\nB" }, "A"), true);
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
  assert.match(__DEF_HASH__, /^def:[0-9a-f]{40}$/);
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

test("the hash of a definition covers its settings, not only its structure", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "def-hash-"));
  try {
    const hashOf = (name, definition) => {
      writeDefinition(path.join(dir, name), definition);
      return readDefinition(path.join(dir, name)).__DEF_HASH__;
    };
    const base = { name: "Probe Hash", read_only: 0, doc_structure: [{ element: "input", data: { name: "a", label: "A" } }] };
    const hash = hashOf("a", base);
    assert.equal(hashOf("b", { doc_structure: base.doc_structure, read_only: 0, name: "Probe Hash" }), hash, "the order says nothing");
    assert.notEqual(hashOf("c", { ...base, read_only: 1 }), hash);
    assert.notEqual(hashOf("d", { ...base, doc_structure: [] }), hash);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
