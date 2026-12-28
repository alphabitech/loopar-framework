import { test } from "node:test";
import assert from "node:assert/strict";
import {
  args, trueValue, trueToBinary, JSONparse, Capitalize, avatar, decamelize, projectPath, toEntityKey, kebabToPascal,
} from "../../packages/loopar/core/global/helper.ts";

test("args(): positional arguments map onto the schema", () => {
  assert.deepEqual(args(["document", "name", "fields"], ["User", "admin", ["email"]]),
    { document: "User", name: "admin", fields: ["email"] });
});

test("args(): a single object with schema keys is taken as named arguments", () => {
  assert.deepEqual(args(["document", "name"], [{ document: "User", name: "admin" }]),
    { document: "User", name: "admin" });
});

test("args(): (first, options) when the object only holds options", () => {
  assert.deepEqual(args(["document", "name", "fields"], ["User", { ifNotFound: null, includeDeleted: true }]),
    { document: "User", ifNotFound: null, includeDeleted: true });
});

test("args(): (first, filter) keeps the filter as the second argument", () => {
  // getDoc("User", { email }) — the filter used to be read as options and dropped.
  assert.deepEqual(args(["document", "name", "fields"], ["User", { email: "a@b.c" }]),
    { document: "User", name: { email: "a@b.c" } });
});

test("args(): trailing options after every positional argument", () => {
  assert.deepEqual(args(["document", "field", "name"], ["User", "email", "admin", { ifNotFound: "x" }]),
    { document: "User", field: "email", name: "admin", ifNotFound: "x" });
});

test("trueValue()/trueToBinary() accept the framework's truthy spellings only", () => {
  for (const v of [true, "true", 1, "1"]) assert.equal(trueValue(v), true, String(v));
  for (const v of [false, "false", 0, "0", "", null, undefined, "yes"]) assert.equal(trueValue(v), false, String(v));
  assert.equal(trueToBinary("1"), 1);
  assert.equal(trueToBinary("no"), 0);
});

test("JSONparse() parses strings, passes parsed values through, falls back on bad input", () => {
  assert.deepEqual(JSONparse('{"a":1}'), { a: 1 });
  const arr = [{ a: 1 }];
  assert.equal(JSONparse(arr, []), arr);
  assert.deepEqual(JSONparse("{not json", []), []);
});

test("name helpers", () => {
  assert.equal(Capitalize("loopar"), "Loopar");
  assert.equal(avatar("Couple Hardwood Floors"), "CH");
  assert.equal(decamelize("PrintFormatBuilder"), "print-format-builder");
  assert.equal(kebabToPascal("print-format-builder"), "PrintFormatBuilder");
  assert.equal(toEntityKey("Print%20Format-Builder"), "printformatbuilder");
});

test("decamelize(): spaces separate words, whatever the case of the next word", () => {
  assert.equal(decamelize("Point of Sale"), "point-of-sale");
  assert.equal(decamelize("REN POS"), "ren-pos");
  assert.equal(decamelize("Gym POS"), "gym-pos");
  assert.equal(decamelize("Point of SaleController.js"), "point-of-sale-controller.js");
  assert.equal(decamelize("  Cash   Shift "), "cash-shift");
});

test("projectPath(): names inside the project as on disk; the folder it is in, as it is", () => {
  const root = "/srv/My Loopar";
  assert.equal(projectPath(root, `${root}/apps/Night Shift/NightShiftController`), `${root}/apps/night-shift/night-shift-controller`);
  assert.equal(projectPath(root, root), root);
  assert.equal(projectPath(root, projectPath(root, `${root}/sites/dev`)), `${root}/sites/dev`, "made from another one");
  assert.equal(projectPath(root, "/apps/Night Shift"), "/apps/night-shift");
  assert.equal(projectPath(root, "/srv/My Loopar Two/apps"), "/srv/my-loopar-two/apps", "one that only starts the same");
});
