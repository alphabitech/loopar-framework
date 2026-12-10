import { test } from "node:test";
import assert from "node:assert/strict";
import { printKind } from "../../packages/loopar/core/global/print-value.ts";

test("an input prints the way its column format does", () => {
  assert.equal(printKind("input", {}), "text");
  assert.equal(printKind("input", { format: "currency" }), "money");
  assert.equal(printKind("input", { format: "Decimal" }), "decimal");
  assert.equal(printKind("input", { format: "integer" }), "int");
  assert.equal(printKind("input", { format: "percent" }), "decimal");
  assert.equal(printKind("input", { format: "json" }), "skip");
});

test("an element without a way of its own prints by its format", () => {
  assert.equal(printKind("date", {}), "date");
  assert.equal(printKind("date_time", {}), "datetime");
  assert.equal(printKind("time", {}), "time");
  assert.equal(printKind("range", {}), "decimal");
  assert.equal(printKind("rating", {}), "int");
});

test("an element's own way wins over its format", () => {
  assert.equal(printKind("checkbox", {}), "bool");
  assert.equal(printKind("select", { format: "int" }), "option");
  assert.equal(printKind("connection", {}), "option");
  assert.equal(printKind("textarea", {}), "multiline");
  assert.equal(printKind("form_table", {}), "table");
  assert.equal(printKind("password", {}), "skip");
  assert.equal(printKind("id", {}), "skip");
});

test("what isn't a field prints as text", () => {
  assert.equal(printKind("heading", {}), "text");
  assert.equal(printKind("no_such_element", {}), "text");
});

