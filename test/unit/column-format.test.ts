import { test } from "node:test";
import assert from "node:assert/strict";
import "loopar";
import { resolveColumnFormat } from "../../packages/loopar/core/global/element-definition.ts";

const field = (data?) => ({ element: "input", data });

test("column format: format \"text\" is TEXT, whatever its case", () => {
  assert.equal(resolveColumnFormat(field({ format: "text" })), "text");
  assert.equal(resolveColumnFormat(field({ format: "TEXT" })), "text");
  assert.equal(resolveColumnFormat(field({ format: "longtext" })), "longtext");
});

test("column format: a field's format is its `format` alone (the input's `type` is not one)", () => {
  assert.equal(resolveColumnFormat(field({ type: "integer" })), null);
  assert.equal(resolveColumnFormat(field({ type: "number" })), null);
});

test("column format: aliases still resolve through format", () => {
  assert.equal(resolveColumnFormat(field({ format: "integer" })), "int");
  assert.equal(resolveColumnFormat(field({ format: "read_only" })), "data");
  assert.equal(resolveColumnFormat(field({ format: "nope" })), null);
});
