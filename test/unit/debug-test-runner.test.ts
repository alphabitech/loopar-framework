import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runTests, listTestFiles, selectTestFiles } from "../../packages/loopar/core/debug/test-runner.ts";

// A throwaway repo with test files, written to the OS temp dir: a fixture
// under test/ would be picked up (and fail) by the main suite.
const SAMPLE = `
import { test, describe } from "node:test";
import assert from "node:assert/strict";
test("passes", () => assert.equal(1 + 1, 2));
test("fails", () => assert.deepEqual({ a: 1 }, { a: 2 }));
describe("group", () => {
  test("inner passes", () => {});
  test.skip("inner skipped", () => {});
});
test("prints", () => { console.log("hello from the fixture"); });
`;

let root;
before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-runner-"));
  fs.mkdirSync(path.join(root, "test", "unit"), { recursive: true });
  fs.writeFileSync(path.join(root, "test", "unit", "sample.test.js"), SAMPLE);
  // An app's own tests (apps/<app>/test/) and a throwaway test app that must be skipped.
  fs.mkdirSync(path.join(root, "apps", "shop", "test", "unit"), { recursive: true });
  fs.writeFileSync(path.join(root, "apps", "shop", "test", "orders.test.js"), `import { test } from "node:test"; test("ok", () => {});`);
  fs.writeFileSync(path.join(root, "apps", "shop", "test", "unit", "price.test.js"), `import { test } from "node:test"; test("ok", () => {});`);
  fs.mkdirSync(path.join(root, "apps", "loopar-test-123", "test"), { recursive: true });
  fs.writeFileSync(path.join(root, "apps", "loopar-test-123", "test", "x.test.js"), "");
});
after(() => fs.rmSync(root, { recursive: true, force: true }));

test("listTestFiles(): framework tests first, then each app's, with their suite and owner", () => {
  assert.deepEqual(listTestFiles(root), [
    { file: "test/unit/sample.test.js", app: "core", suite: "unit" },
    { file: "apps/shop/test/orders.test.js", app: "shop", suite: "integration" },
    { file: "apps/shop/test/unit/price.test.js", app: "shop", suite: "unit" },
  ]);
});

test("selectTestFiles(): by suite and by owner", () => {
  assert.deepEqual(selectTestFiles(root, { suite: "unit" }), ["test/unit/sample.test.js", "apps/shop/test/unit/price.test.js"]);
  assert.deepEqual(selectTestFiles(root, { app: "core" }), ["test/unit/sample.test.js"]);
  assert.deepEqual(selectTestFiles(root, { app: "shop", suite: "integration" }), ["apps/shop/test/orders.test.js"]);
});

test("runTests(): structured counts, failures with assertion detail, captured output", async () => {
  const seen = [];
  const run = runTests({ root, suite: "unit", app: "core", onEvent: (ev?) => seen.push(ev.type) });
  const result: any = await run.promise;

  assert.equal(result.status, "failed");
  assert.deepEqual(result.counts, { tests: 5, pass: 3, fail: 1, skip: 1, todo: 0, cancelled: 0 });
  assert.equal(result.files[0].file, "test/unit/sample.test.js");
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].name, "fails");
  assert.equal(result.failures[0].error.name, "AssertionError");
  assert.match(result.failures[0].error.message, /a: 1[\s\S]*a: 2/);
  assert.ok(result.tests.find((t) => t.name === "inner passes").path.includes("group"));
  assert.ok(result.output.some((o) => o.text.includes("hello from the fixture")));
  assert.ok(seen.includes("done"));
});

test("runTests(): only files of the repo can be selected", () => {
  assert.throws(() => runTests({ root, files: ["../../../etc/passwd"] }), /Not a test file/);
  assert.throws(() => runTests({ root, suite: "nope" }), /Unknown test suite/);
  assert.throws(() => runTests({ root, app: "nope" }), /No tests for "nope"/);
});

test("runTests(): files are reported relative to the repo even through a symlinked root", async (t) => {
  const link = path.join(os.tmpdir(), `loopar-runner-link-${process.pid}`);
  fs.rmSync(link, { force: true });
  fs.symlinkSync(root, link);
  t.after(() => fs.rmSync(link, { force: true }));
  const result = await runTests({ root: link, suite: "unit", app: "core" }).promise;
  assert.equal(result.files[0].file, "test/unit/sample.test.js");
});
