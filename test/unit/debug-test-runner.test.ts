import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runPool, runTests, listTestFiles, selectTestFiles } from "../../packages/loopar/core/debug/test-runner.ts";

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

test("runTests(): several files run at the same time, each with its own results", async () => {
  const files = ["one", "two"].map((n) => `apps/pair/test/unit/${n}.test.js`);
  fs.mkdirSync(path.join(root, "apps", "pair", "test", "unit"), { recursive: true });
  // Each file waits for the other's mark: one after another, both would fail.
  for (const [me, other] of [["one", "two"], ["two", "one"]]) {
    fs.writeFileSync(path.join(root, `apps/pair/test/unit/${me}.test.js`), `
      import { test } from "node:test"; import fs from "node:fs";
      test("meets ${other}", async () => {
        fs.writeFileSync(${JSON.stringify(path.join(root, me))}, "");
        for (let i = 0; i < 200 && !fs.existsSync(${JSON.stringify(path.join(root, other))}); i++) await Bun.sleep(50);
        if (!fs.existsSync(${JSON.stringify(path.join(root, other))})) throw new Error("alone");
      });`);
  }
  try {
    const result: any = await runTests({ root, files, jobs: 2 }).promise;
    assert.equal(result.status, "passed");
    assert.deepEqual(result.files.map((f) => [f.file, f.pass]).sort(), files.map((f) => [f, 1]).sort());
  } finally {
    fs.rmSync(path.join(root, "apps", "pair"), { recursive: true, force: true });
  }
});

test("runPool(): files marked @test-alone run last, by themselves", async () => {
  const files = ["a", "marked", "b", "quoted"].map((n) => `${n}.test.js`);
  for (const f of files) fs.writeFileSync(path.join(root, f), f.startsWith("marked") ? "// @test-alone: shared file\n" : 'const s = "@test-alone";\n');
  let active = 0;
  const ran = [];
  await runPool(root, files, 4, async (file) => {
    active++;
    await Bun.sleep(5);
    ran.push([file, active]);
    active--;
  });
  assert.deepEqual(ran.at(-1), ["marked.test.js", 1]);
  assert.equal(ran.length, 4);
  assert.equal(ran[0][1], 3);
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
