import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar, getOrCreateTenantInstance } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { clearData, clearPlan, checkClear } from "../../packages/loopar/core/document/clear-data.ts";
import { startClearJob, backupJob } from "../../packages/loopar/core/backup/core-ops.ts";

/*
 * Clear data: a tenant tried out with test records starts production —
 * transactions go (with their child rows, history and comments), master data
 * only on request, configuration always stays, links of the records that
 * stay are emptied, numbering restarts and the apps' clear-data.js hook runs.
 * On test entities of every kind; erp's own classification and hook:
 * apps/erp/test/clear-data.test.ts.
 */

const HOOK = `
import { loopar } from "loopar";
export async function after({ entities, masters }) {
  // What an app keeps derived from cleared records (like erp's item stock).
  await loopar.db.qx()("Probe Customer").update({ open_orders: 0 });
  globalThis.__probeClearHook = { entities, masters };
}
`;

let t, customer, applicant;
const q = () => loopar.db.qx();
const count = async (table?, where: Record<string, any> = {}) => Number((await q()(table).where(where).count({ n: "*" }).first()).n);

before(async () => {
  t = await bootTestTenant({
    entities: {
      "Probe Setting": {
        data_kind: "config",
        fields: [{ name: "default_customer", element: "connection", options: "Probe Customer" }],
      },
      "Probe Customer": {
        data_kind: "master",
        naming_series: "PC-.####",
        fields: [
          { name: "customer_name" },
          { name: "open_orders", format: "int" },
          { name: "applicant", element: "connection", options: "Probe Applicant" },
        ],
      },
      "Probe Applicant": { data_kind: "transaction", fields: [{ name: "full_name" }] },
      "Probe Order Line": { is_child: 1, fields: [{ name: "description" }, { name: "rate", format: "decimal" }] },
      "Probe Order": {
        data_kind: "transaction",
        naming_series: "PO-.####",
        enable_history: 1,
        enable_comments: 1,
        fields: [
          { name: "customer", element: "connection", options: "Probe Customer" },
          { name: "lines", element: "form_table", options: "Probe Order Line" },
        ],
      },
    },
    appFiles: { "clear-data.js": HOOK },
  });
  await t.run(async () => {
    const a = await loopar.newDocument("Probe Applicant", { name: "ana", full_name: "Ana" });
    await a.save();
    applicant = a.name;
    const c = await loopar.newDocument("Probe Customer", { customer_name: "Trial Co", open_orders: 1, applicant });
    await c.save();
    customer = c.name;
    const o = await loopar.newDocument("Probe Order", { customer, lines: [{ description: "Sanding", rate: 300 }] });
    await o.save();
    await q()("Comment").insert({ name: `c-${Date.now()}`, document: "Probe Order", document_name: o.name, comment: "Looks good" });
  });
});
after(async () => { await t?.teardown(); });

test("the plan empties transactions, keeps configuration and only names master data on request", async () => {
  await t.run(async () => {
    const plan = clearPlan();
    for (const e of ["Probe Order", "Probe Applicant"]) assert.ok(plan.entities.includes(e), `${e} is cleared`);
    for (const e of ["Probe Customer", "Probe Setting", "Probe Order Line"]) assert.ok(!plan.entities.includes(e), `${e} stays`);
    assert.ok(plan.children.some((c) => c.entity === "Probe Order Line"), "order lines go with their orders");
    assert.ok(plan.unlink.some((l) => l.entity === "Probe Customer" && l.field === "applicant"), "the customer's applicant link is emptied");
    assert.ok(plan.attached.includes("Document History") && plan.attached.includes("Comment"));

    const withMasters = clearPlan({ masters: true });
    assert.ok(withMasters.entities.includes("Probe Customer"), "customers go with masters");
    assert.ok(!withMasters.entities.includes("Probe Setting"), "configuration always stays");
  });
});

test("clearing transactions leaves configuration and master data, and restarts numbering", async () => {
  await t.run(async () => {
    assert.ok(await count("Naming Series", { name: "PO-#" }), "the order used its series");
    const report = await clearData();

    for (const e of ["Probe Order", "Probe Applicant", "Probe Order Line"]) assert.equal(await count(e), 0, `${e} is empty`);
    assert.equal(await count("Comment", { document: "Probe Order" }), 0, "the order's comment went with it");
    assert.equal(await count("Document History", { document: "Probe Order" }), 0, "and its history");
    assert.ok(await count("Document History", { document: "Probe Customer" }) > 0, "the customers keep theirs");

    assert.equal(await count("Probe Customer"), 1, "customers stay");
    assert.equal(await loopar.db.getValue("Probe Customer", "applicant", customer), null, "the customer stays, unlinked");
    assert.equal(Number(await loopar.db.getValue("Probe Customer", "open_orders", customer)), 0, "the app's hook reset what it derives");
    assert.deepEqual(globalThis.__probeClearHook?.masters, false);

    assert.ok(report.series.includes("PO-#"), "the order series restarts");
    assert.equal(await count("Naming Series", { name: "PO-#" }), 0);
    assert.equal(await count("Naming Series", { name: "PC-#" }), 1, "the customer series is kept");
    assert.ok(report.apps.includes(t.app));
    assert.deepEqual(report.warnings, []);

    // Production starts at number one.
    const o = await loopar.newDocument("Probe Order", { customer, lines: [{ description: "Real", rate: 10 }] });
    await o.save();
    assert.match(o.name, /-0001$/);
  });
});

test("with master data, customers go too; configuration stays, and so does the master it points to", async () => {
  await t.run(async () => {
    const kept = await loopar.newDocument("Probe Customer", { customer_name: "Walk-in" });
    await kept.save();
    await (await loopar.newDocument("Probe Setting", { name: "default", default_customer: kept.name })).save();

    const report = await clearData({ masters: true });
    assert.deepEqual((await q()("Probe Customer").select("name")).map((r) => r.name), [kept.name], "only the customer the configuration uses stays");
    assert.equal(report.kept["Probe Customer"], 1);
    assert.equal(await count("Probe Order"), 0);
    assert.equal(await count("Naming Series", { name: "PC-#" }), 0, "the customer series restarts too");
  });
});

test("a required link from a record that stays blocks the clear before anything is written", async () => {
  await t.run(async () => {
    const meta = loopar.getRef("Probe Customer").__FIELD_META__.applicant;
    const a = await loopar.newDocument("Probe Applicant", { name: "ben", full_name: "Ben" });
    await a.save();
    await (await loopar.newDocument("Probe Customer", { customer_name: "Ben Co", applicant: a.name })).save();
    meta.required = 1; // as if the customer required its applicant
    try {
      await assert.rejects(() => checkClear(), /Probe Customer\.applicant → Probe Applicant/);
      assert.equal(await count("Probe Applicant"), 1, "nothing was deleted");
    } finally {
      delete meta.required;
    }
  });
});

test("the job takes a pre-clear backup first and reports what it removed", async () => {
  await t.run(async () => {
    await (await loopar.newDocument("Probe Customer", { customer_name: "Late Co" })).save();
    await q()("Probe Setting").del();
    await q()("Document Single Values").where({ document: "Probe Setting" }).del();
  });
  const before = await t.run(() => count("Probe Customer"));
  startClearJob({ tenant: t.name, masters: true });
  let job;
  for (let i = 0; i < 200; i++) {
    await new Promise((r) => setTimeout(r, 100));
    job = backupJob(t.name);
    if (job?.finishedAt) break;
  }
  assert.equal(job?.ok, true, job?.error || "the job finished");
  assert.match(job.result.snapshot, /__pre-clear\.tar\.gz/);
  assert.equal(job.result.entities["Probe Customer"], before);
  // The job unplugs the tenant; its next request (here, this) initializes it on the emptied data.
  await getOrCreateTenantInstance(t.name);
  await t.run(async () => assert.equal(await count("Probe Customer"), 0));
});
