import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { relatedListData } from "../../packages/loopar/core/document/related-list.ts";

/* A related list: records of their own shown in the form of the one they point at (AI Provider and its models). */
let t;
before(async () => { t = await bootTestTenant(); });
after(async () => { await t?.teardown(); });

test("a provider shows its models, which stay independent of its form", () => t.run(async () => {
  loopar.auth.user = () => "Administrator";
  const list = (name) => relatedListData("AI Provider", name, "aip_models") as Promise<any>;
  assert.match((await list(null)).issue, /Save the record first/);

  for (const name of ["Acme", "Other"]) await (await loopar.newDocument("AI Provider", { name, api_key: "k" })).save();
  await (await loopar.newDocument("AI Model", { name: "Fast", model_id: "acme-fast", ai_provider: "Acme" })).save();
  await (await loopar.newDocument("AI Model", { name: "Slow", ai_provider: "Other" })).save();

  const { link_field, rows, headers, can_create, total } = await list("Acme");
  assert.deepEqual([link_field, rows.map((r) => r.name), can_create, total], ["ai_provider", ["Fast"], true, 1]);
  assert.equal(headers.model_id, "Model ID");

  const provider = await loopar.getDocument("AI Provider", "Acme") as any;
  provider.base_url = "https://acme.test/v1";
  await provider.save();
  assert.equal((await list("Acme")).total, 1);
  await assert.rejects(async () => (await loopar.getDocument("AI Provider", "Acme") as any).delete(), /connected to/);
}));
