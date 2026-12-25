/**
 * The source files the designer's "Code" tab reads and writes
 * (packages/loopar/core/document/entity-code.ts).
 */
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { codeFiles, saveCode, syntaxIssue, unappliedCode } from "loopar/core/document/entity-code";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-entity-code-"));
const dir = path.join(root, "cash-shift");
const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), content);
};
const read = (file: string) => fs.readFileSync(path.join(dir, file), "utf8");
const FORM = "client/cash-shift-form.tsx";

beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  write("cash-shift.ts", "export default class CashShift {}\n");
  write("cash-shift.def.ts", 'export default defineEntity({ name: "Cash Shift" });\n');
  write("cash-shift-controller.ts", "export default class CashShiftController {}\n");
  write("cash-shift.api.ts", "export const open = () => {};\n");
  write(FORM, "export default () => <p>one</p>;\n");
  write("client/parts/totals.tsx", "export const Totals = () => null;\n");
});
after(() => fs.rmSync(root, { recursive: true, force: true }));

const hashOf = (file: string) => codeFiles(dir).find((f) => f.file === file)!.hash;

test("the files of an entity, by what they are: all but its definition are editable", () => {
  assert.deepEqual(codeFiles(dir).map((f) => [f.group, f.file, f.editable]), [
    ["form", FORM, true],
    ["model", "cash-shift.ts", true],
    ["model", "cash-shift.def.ts", false],
    ["controller", "cash-shift-controller.ts", true],
    ["controller", "cash-shift.api.ts", true],
    ["view", "client/parts/totals.tsx", true],
  ]);
});

test("an entity without a form starts from a template that parses; a child entity has none", () => {
  fs.rmSync(path.join(dir, FORM));
  const form = codeFiles(dir)[0];
  assert.deepEqual([form.file, form.exists, form.hash], [FORM, false, ""]);
  assert.equal(syntaxIssue(form.file, form.content), null);
  assert.ok(!fs.existsSync(path.join(dir, FORM)), "listing writes nothing");
  assert.ok(!codeFiles(dir, { isChild: true }).some((f) => f.group === "form"));

  const page = codeFiles(dir, { builtWith: "Page Builder" });
  assert.ok(!page.some((f) => f.group === "form"));
  assert.equal(page.find((f) => !f.exists)?.file, "client/cash-shift-page.tsx");

  assert.deepEqual(saveCode(dir, { file: FORM, content: form.content, hash: "" }), { saved: true, created: true, hash: hashOf(FORM) });
  assert.equal(read(FORM), form.content);
});

test("a save writes the file and answers its new hash", () => {
  const content = "export default () => <p>two</p>;\n";
  assert.deepEqual(saveCode(dir, { file: FORM, content, hash: hashOf(FORM) }), { saved: true, created: false, hash: hashOf(FORM) });
  assert.equal(read(FORM), content);
});

test("saved server code waits for the core to start again; client code doesn't", () => {
  saveCode(dir, { file: FORM, content: "export default () => null;\n", hash: hashOf(FORM) });
  assert.deepEqual(unappliedCode(root), []);
  saveCode(dir, { file: "cash-shift.ts", content: "export default class CashShift { a = 1 }\n", hash: hashOf("cash-shift.ts") });
  saveCode(dir, { file: "cash-shift.ts", content: "export default class CashShift { a = 2 }\n", hash: hashOf("cash-shift.ts") });
  assert.deepEqual(unappliedCode(root), ["cash-shift/cash-shift.ts"]);
});

test("code that doesn't parse is not written: the answer says where", () => {
  const before = read(FORM);
  const result = saveCode(dir, { file: FORM, content: "const a = 1;\nexport default () => <p>;\n", hash: hashOf(FORM) });
  assert.ok("issue" in result && result.issue.message && result.issue.line >= 2, JSON.stringify(result));
  assert.equal(read(FORM), before);
});

test("a file changed on disk meanwhile is not overwritten", () => {
  const hash = hashOf(FORM);
  write(FORM, "export default () => <p>someone else</p>;\n");
  const result = saveCode(dir, { file: FORM, content: "export default () => null;\n", hash });
  assert.deepEqual(result, { saved: false, conflict: { content: read(FORM), hash: hashOf(FORM) } });
  assert.match(read(FORM), /someone else/);
});

test("nothing but the listed files can be written, and never the definition", () => {
  const DEF = "cash-shift.def.ts";
  assert.throws(() => saveCode(dir, { file: DEF, content: "", hash: hashOf(DEF) }), /read only/);
  for (const file of ["../x.tsx", "client/../../x.tsx", "client/other.tsx", path.join(dir, FORM), ""]) {
    assert.throws(() => saveCode(dir, { file, content: "", hash: "" }), /not a source file/);
  }
  assert.ok(!fs.existsSync(path.join(root, "x.tsx")));
});

test("links in client/ are not followed", () => {
  fs.writeFileSync(path.join(root, "outside.tsx"), "secret");
  fs.symlinkSync(path.join(root, "outside.tsx"), path.join(dir, "client/linked.tsx"));
  assert.ok(!codeFiles(dir).some((f) => f.file.includes("linked")));
});
