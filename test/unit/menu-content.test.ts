import { test } from "node:test";
import assert from "node:assert/strict";
import { hasMenuLabel } from "../../packages/loopar/src/components/menu-content-utils.ts";

test("menu labels with no visible text are treated as absent", () => {
  assert.equal(hasMenuLabel(undefined), false);
  assert.equal(hasMenuLabel(""), false);
  assert.equal(hasMenuLabel("  \n"), false);
  assert.equal(hasMenuLabel("Getting started"), true);
});
