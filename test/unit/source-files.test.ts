import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  findSource,
  sourcePath,
  stripSourceExtension,
  isSourceExtension,
  GENERATED_SOURCE_EXTENSION,
} from "loopar/core/source-files";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "loopar-src-"));

test("findSource: null when neither .ts nor .js exists", () => {
  assert.equal(findSource(path.join(tmp(), "invoice")), null);
});

test("findSource: finds the .js", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "invoice.js"), "export default 1;");
  assert.equal(findSource(path.join(dir, "invoice")), path.join(dir, "invoice.js"));
});

test("findSource: .ts wins over a leftover .js", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "invoice.js"), "export default 1;");
  fs.writeFileSync(path.join(dir, "invoice.ts"), "export default 2;");
  assert.equal(findSource(path.join(dir, "invoice")), path.join(dir, "invoice.ts"));
});

test("sourcePath: the generated extension when nothing exists", () => {
  const base = path.join(tmp(), "invoice-controller");
  assert.equal(sourcePath(base), `${base}.${GENERATED_SOURCE_EXTENSION}`);
});

test("stripSourceExtension / isSourceExtension", () => {
  assert.equal(stripSourceExtension("0001-move-rates.js"), "0001-move-rates");
  assert.equal(stripSourceExtension("0001-move-rates.ts"), "0001-move-rates");
  assert.equal(stripSourceExtension("customer.api.ts"), "customer.api");
  assert.equal(isSourceExtension("js"), true);
  assert.equal(isSourceExtension(".ts"), true);
  assert.equal(isSourceExtension("json"), false);
  assert.equal(isSourceExtension("jsx"), false);
});

test("a .ts module found by findSource runs in Node (type stripping)", async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "probe.ts"),
    "export default class Probe { total(a: number, b: number): number { return a + b; } }\n");
  const { default: Probe } = await import(findSource(path.join(dir, "probe")));
  assert.equal(new Probe().total(2, 3), 5);
});
