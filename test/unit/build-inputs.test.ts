/**
 * Does the code on disk need a build? (packages/loopar/bin/build-inputs.ts)
 * and which apps wait for a reload (core/server/loaded-code.ts).
 */
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildStatus, collectInputs, writeInputs } from "loopar/bin/build-inputs";
import { changedSinceBoot, noteLoadedCode } from "loopar/core/server/loaded-code";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-build-inputs-"));
const release = path.join(root, "dist");
const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), content);
};
const VIEW = "apps/shop/modules/sales/entities/order/client/order-form.tsx";
const SHARED = "apps/shop/modules/sales/totals.ts";
const MODEL = "apps/shop/modules/sales/entities/order/order.ts";
const DEFINITION = "apps/shop/modules/sales/entities/order/order.def.ts";
const reasons = async () => (await buildStatus(root, release)).changes.map((c) => `${c.app}:${c.reason}`);

async function build() {
  for (const target of ["client", "server"] as const) {
    writeInputs(release, target, await collectInputs(root, target, [path.join(root, VIEW), path.join(root, SHARED), "\0virtual:x"]));
  }
}

beforeEach(async () => {
  for (const dir of ["apps", "dist", "packages"]) fs.rmSync(path.join(root, dir), { recursive: true, force: true });
  // Tailwind is resolved from vite-env.
  fs.mkdirSync(path.join(root, "packages"));
  fs.symlinkSync(path.join(process.cwd(), "packages/vite-env"), path.join(root, "packages/vite-env"));
  write("app/src/styles/main.css", '@tailwind utilities;\n@source "../../../apps/shop/modules";\n');
  write("bun.lock", "1");
  write(VIEW, 'export default () => <p className="flex" />;');
  write(SHARED, "export const total = 1;");
  write(MODEL, "export default class Order {}");
  write(DEFINITION, 'export default { label: "Order", class: "mt-2" };');
  write("apps/shop/package.json", '{ "version": "1.0.0", "dependencies": { "a": "1" } }');
  await build();
});
after(() => fs.rmSync(root, { recursive: true, force: true }));

test("nothing changed: no build", async () => {
  assert.deepEqual(await buildStatus(root, release), { state: "current", changes: [] });
});

test("a server model, a label or the app's version ask for no build", async () => {
  write(MODEL, "export default class Order { total() {} }");
  write(DEFINITION, 'export default { label: "Sales order", class: "mt-2" };');
  write("apps/shop/package.json", '{ "version": "1.0.1", "dependencies": { "a": "1" } }');
  assert.deepEqual(await reasons(), []);
});

test("a view, or a file outside client/ that one imports, asks for a build", async () => {
  write(SHARED, "export const total = 2;");
  const { state, changes } = await buildStatus(root, release);
  assert.equal(state, "outdated");
  assert.deepEqual(changes, [{ app: "shop", reason: "code", files: [SHARED] }]);
  write(SHARED, "export const total = 1;"); // back to what was built
  assert.deepEqual(await reasons(), []);
});

test("a new view asks for a build, though nothing imports it yet", async () => {
  write("apps/shop/modules/sales/entities/order/client/order-list.tsx", "export default null;");
  assert.deepEqual(await reasons(), ["shop:code"]);
});

test("a class the stylesheet doesn't have asks for a build", async () => {
  // Put together here: Tailwind scans test/ too, and would add it to the framework's stylesheet.
  write(DEFINITION, `export default { label: "Order", class: "${["mt", "[137px]"].join("-")}" };`);
  assert.deepEqual(await reasons(), ["loopar:styles"]);
});

test("libraries: declared or installed ones; a removed app", async () => {
  write("apps/shop/package.json", '{ "dependencies": { "a": "2" } }');
  assert.deepEqual(await reasons(), ["shop:libraries"]);
  fs.rmSync(path.join(root, "apps/shop"), { recursive: true });
  assert.deepEqual(await reasons(), ["shop:removed"]);
});

test("a release from before builds recorded their inputs: can't tell", async () => {
  fs.rmSync(release, { recursive: true });
  assert.equal((await buildStatus(root, release)).state, "unknown");
});

test("an app pulled since the core started waits for a reload", () => {
  const git = (dir: string, commit: string) => {
    write(`${dir}.git/HEAD`, "ref: refs/heads/main\n");
    write(`${dir}.git/refs/heads/main`, `${commit}\n`);
  };
  git("", "aaa");
  git("apps/shop/", "bbb");
  noteLoadedCode(root);
  assert.deepEqual(changedSinceBoot(root), []);
  git("apps/shop/", "ccc");
  assert.deepEqual(changedSinceBoot(root), ["shop"]);
  // git gc moves the branch to packed-refs: same commit, nothing pulled.
  git("apps/shop/", "bbb");
  fs.rmSync(path.join(root, "apps/shop/.git/refs/heads/main"));
  write("apps/shop/.git/packed-refs", "# pack-refs\nbbb refs/heads/main\n");
  assert.deepEqual(changedSinceBoot(root), []);
});
