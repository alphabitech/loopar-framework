/**
 * app/auto/tailwind-apps.css: the app folders Tailwind scans. main.css imports
 * it, so a build needs it before Loopar ever started (a fresh clone).
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeAppsTailwindSources } from "loopar/core/loopar/tailwind-sources";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-tailwind-"));
const file = path.join(root, "app", "auto", "tailwind-apps.css");
const lines = () => fs.readFileSync(file, "utf8").split("\n").filter((l) => l.startsWith("@source"));
after(() => fs.rmSync(root, { recursive: true, force: true }));

test("without apps it still writes the file", () => {
  writeAppsTailwindSources(root);
  assert.deepEqual(lines(), []);
});

test("lists each app's modules and elements, and follows a new app", () => {
  for (const dir of ["b/modules", "a/modules", "a/elements", "a/node_modules", ".hidden/modules"]) fs.mkdirSync(path.join(root, "apps", dir), { recursive: true });
  writeAppsTailwindSources(root);
  assert.deepEqual(lines(), [
    '@source "../../apps/a/modules";',
    '@source "../../apps/a/elements";',
    '@source "../../apps/b/modules";',
  ]);
});

test("unchanged, the file is left alone", () => {
  fs.utimesSync(file, 1, 1);
  writeAppsTailwindSources(root);
  assert.equal(fs.statSync(file).mtimeMs, 1000);
});
