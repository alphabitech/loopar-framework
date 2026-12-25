// Data written inside a <script> of the page can't close the element.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { scriptJson } from "loopar/core/global/script-json";

test("no value can close the script element, and it reads back the same", () => {
  const value = {
    text: "</script><script>alert(1)</script>",
    comment: "<!-- <script>",
    nested: [{ html: "<p>a & b > c</p>" }],
    "</script>": "a key too",
  };
  const json = scriptJson(value);
  assert.ok(!json.includes("<"));
  assert.deepEqual(JSON.parse(json), value);
});

test("undefined writes valid JSON", () => {
  assert.equal(scriptJson(undefined), "null");
});

test("the workspace page writes no unescaped JSON", () => {
  const file = new URL("../../packages/loopar/core/controller/workspace-controller.ts", import.meta.url);
  assert.ok(!/\$\{\s*JSON\.stringify\(/.test(fs.readFileSync(file, "utf8")));
});
