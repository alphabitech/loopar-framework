import { test } from "node:test";
import assert from "node:assert/strict";
import "loopar";
import { encodeValues, decodeValues, jsonObject } from "../../packages/loopar/core/global/json-values.ts";

const meta = {
  title: { element: "input" }, zip: { element: "input" }, port: { element: "input", format: "int" },
  rate: { element: "input", format: "decimal" }, on: { element: "switch" }, secret: { element: "password" },
  starts: { element: "date_time" }, extra: { element: "metadata" }, tags: { element: "connection", options: "Role", multiple: 1 },
};

test("each value is kept with its field's type and read back as a column's", () => {
  const given = {
    title: "true", zip: "01902", port: "587", rate: "15.6", on: 1, secret: "enc:x",
    starts: "2026-12-31 18:22:00", extra: '[{"name":"a","value":"1"}]', tags: '["Desk User"]',
  };
  const data = encodeValues(given, meta);
  assert.deepEqual(data, { ...given, port: 587, rate: 15.6, on: true, extra: [{ name: "a", value: "1" }] });
  assert.deepEqual(decodeValues(JSON.parse(JSON.stringify(data)), meta), { ...given, port: 587, rate: 15.6, on: 1 });
});

test("empty values: none in numbers, as they are in text", () => {
  assert.deepEqual(encodeValues({ port: "", rate: null, title: "", on: undefined }, meta), { port: null, rate: null, title: "", on: null });
  assert.deepEqual(decodeValues({ port: null, title: "", on: false }, meta), { port: null, title: "", on: 0 });
});

test("nothing given is lost: numbers JSON can't hold and values of another type stay as text", () => {
  const given = { port: "12345678901234567890", rate: "0.1234567890123456789", extra: "{broken" };
  assert.deepEqual(encodeValues(given, meta), given);
  assert.deepEqual(encodeValues({ port: "abc" }, meta), { port: "abc" });
});

test("a field that changed its format, and one without meta", () => {
  assert.deepEqual(decodeValues({ port: "587", zip: 1902, on: "1" }, meta), { port: 587, zip: "1902", on: 1 });
  assert.deepEqual(encodeValues({ gone: "7" }, meta), { gone: "7" });
  assert.deepEqual(encodeValues({ gone: "7" }, null), { gone: "7" });
});

test("a JSON column reads the same as text or as an object", () => {
  for (const column of ['{"a":1}', { a: 1 }, Buffer.from('{"a":1}')]) assert.deepEqual(jsonObject(column), { a: 1 });
  for (const column of [null, "", "[1]", "x"]) assert.deepEqual(jsonObject(column), {});
});
