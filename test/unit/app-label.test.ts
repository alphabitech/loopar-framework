import test from "node:test";
import assert from "node:assert/strict";
import { appLabel } from "../../packages/loopar/src/workspace/desk/src/app-label.ts";

test("appLabel: a description short enough to be a name names the app", () => {
  assert.equal(appLabel({ name: "acme", description: "Acme Workforce & Logistics Co." }), "Acme Workforce & Logistics Co.");
});

test("appLabel: a sentence, or nothing, leaves the humanized technical name", () => {
  assert.equal(appLabel({ name: "my_app", description: "Customers, projects, billing, sales and accounting" }), "My app");
  assert.equal(appLabel({ name: "my-app", description: "  " }), "My app");
  assert.equal(appLabel({ name: "my-app" }), "My app");
});
