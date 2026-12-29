/** What Loopar Studio counts on, from outside and whatever its version (packages/loopar/bin/agent/contract.ts). */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { typeProblems } from "../../packages/loopar/bin/agent/checks.ts";
import { noteInstance, readInstances } from "../../packages/loopar/bin/agent/instances.ts";

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-home-"));
process.env.LOOPAR_HOME = HOME;
after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const ask = (op: string, input: string) => {
  const ran = Bun.spawnSync([process.execPath, "packages/loopar/bin/agent.ts", op, "-"], { stdin: Buffer.from(input) });
  return JSON.parse(String(ran.stdout).trim().split("\n").at(-1)!);
};

test("the last line it prints is the reply, whether it can or not", () => {
  const { agent, ok, result } = ask("about", "{}");
  assert.deepEqual([agent, ok, result.contract, result.version], [1, true, 1, JSON.parse(fs.readFileSync("package.json", "utf8")).version]);
  assert.ok(Array.isArray(result.sites) && Number.isInteger(result.port) && typeof result.locked === "boolean");
  assert.equal(result.framework, true); // `check` knows "loopar"
  assert.deepEqual([ask("nonsense", "{}").ok, ask("nonsense", "{}").code], [false, "UNKNOWN_OP"]);
  assert.equal(ask("about", "{ half").ok, false);
});

test("a Loopar is on the list of the machine once, however it is reached", () => {
  const link = path.join(HOME, "link");
  fs.symlinkSync(process.cwd(), link);
  noteInstance(process.cwd()); noteInstance(link); noteInstance(HOME);
  assert.deepEqual(readInstances().map((i) => i.path), [fs.realpathSync(process.cwd())]);
});

test("the errors of the types, whatever way they come", () => {
  const want = [{ file: "apps/a/x.ts", line: 2, text: "Cannot find name 'b'. (TS2304)" }];
  assert.deepEqual(typeProblems("<error file=\"apps/a/x.ts\" line=\"2\" column=\"13\" code=\"TS2304\">\nCannot find name 'b'.\n<source>"), want);
  assert.deepEqual(typeProblems("apps/a/x.ts(2,13): error TS2304: Cannot find name 'b'."), want);
  assert.deepEqual(typeProblems("apps/a/x.ts:2:13 - error TS2304: Cannot find name 'b'."), want);
});

test("an editor gets what a file's imports reach, and only what it hasn't yet", () => {
  const file = "apps/loopar/modules/auth/entities/user/user.ts", content = "import { BaseDocument } from 'loopar';\n";
  const first = ask("code-types", JSON.stringify({ file, content })).result;
  assert.equal(first.project, "server");
  assert.ok(first.modules.loopar && first.files.some((f: any) => f.path === first.modules.loopar));
  const known = Object.fromEntries(first.files.map((f: any) => [f.path, f.hash]));
  assert.deepEqual(ask("code-types", JSON.stringify({ file, content, known })).result.files, []);
  assert.equal(ask("code-types", JSON.stringify({ file: "apps/x/modules/y/client/y-form.tsx", content })).result.project, "client");
});
