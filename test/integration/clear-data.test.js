import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loopar, getOrCreateTenantInstance } from "loopar";
import { bootTestTenant } from "../support/tenant.js";
import { clearData, clearPlan, checkClear } from "../../packages/loopar/core/document/clear-data.js";
import { startClearJob, backupJob } from "../../packages/loopar/core/backup/core-ops.js";

/*
 * Clear data: a tenant tried out with test records starts production —
 * transactions go (with their child rows, history, comments and attached
 * requests), master data only on request, configuration always stays, and
 * numbering restarts.
 */

let t, fiscal, se, pay, customer, employee, applicant, quote;
const root = process.cwd();
const erp = (...p) => import(path.join(root, "apps", "erp", "modules", ...p));
const q = () => loopar.db.qx();
const count = async (table, where = {}) => Number((await q()(table).where(where).count({ n: "*" }).first()).n);

before(async () => {
  t = await bootTestTenant({ apps: ["erp"] });
  fiscal = await erp("billing", "fiscal.js");
  fiscal.useFiscalProvider(null);
  se = await erp("stock", "stock-entries.js");
  pay = await erp("billing", "payments.js");
  await t.run(async () => {
    loopar.mail.send = async () => ({ ok: true });
    const { createCustomer } = await erp("crm", "customers.js");
    customer = await createCustomer({ customer_name: "Trial Co", email: "trial@co.test" });

    // Stock: a tracked item received (ledger + its journal entry).
    await (await loopar.newDocument("Item", { name: "PLANK", item_name: "Plank", item_type: "Product", rate: 10, track_stock: 1 })).save();
    const s = await loopar.newDocument("Supplier", { supplier_name: "Mill Inc" });
    await s.save();
    const entry = await loopar.newDocument("Stock Entry", { entry_type: "Receipt", supplier: s.name, lines: [{ item: "PLANK", qty: 5, unit_cost: 4 }] });
    await entry.save();
    await se.postStockEntry(await loopar.getDocument("Stock Entry", entry.name));

    // An issued invoice paid by a payment (child rows, ledger, history).
    const inv = await loopar.newDocument("Invoice", { customer, due_date: "2999-01-01", lines: [{ description: "Sanding", rate: 300 }] });
    await inv.save();
    const doc = await loopar.getDocument("Invoice", inv.name);
    await doc.issue();
    const p = await loopar.newDocument("Payment", { customer, payment_method: "Bank Transfer", amount: 300, allocations: [{ invoice: doc.name, allocated_amount: 300 }] });
    await p.save();
    await pay.postPayment(await loopar.getDocument("Payment", p.name));

    // A quote with a comment and a signature request attached.
    const qt = await loopar.newDocument("Quote", { customer, lines: [{ description: "Install", rate: 900 }] });
    await qt.save();
    quote = qt.name;
    await q()("Comment").insert({ name: `c-${Date.now()}`, document: "Quote", document_name: quote, comment: "Looks good" });
    await q()("Signature Request").insert({ name: `sr-${Date.now()}`, document: "Quote", document_name: quote });

    // A project (naming series PRJ-) for the customer.
    const { createProject } = await erp("projects", "projects.js");
    await createProject({ title: "Kitchen floor", customer });

    // An employee (master) hired from an applicant (transaction).
    const a = await loopar.newDocument("Job Applicant", { full_name: "Ana", email: "ana@co.test" });
    await a.save();
    applicant = a.name;
    const e = await loopar.newDocument("Employee", { full_name: "Ana", job_applicant: applicant });
    await e.save();
    employee = e.name;
  });
});
after(async () => { fiscal?.useFiscalProvider(undefined); await t?.teardown(); });

test("the plan empties transactions, keeps configuration and only names master data on request", async () => {
  await t.run(async () => {
    const plan = clearPlan();
    for (const e of ["Invoice", "Payment", "Journal Entry", "Stock Ledger Entry", "Stock Entry", "Quote", "Project", "Job Applicant"]) {
      assert.ok(plan.entities.includes(e), `${e} is cleared`);
    }
    for (const e of ["Customer", "Item", "Employee", "Account", "Payment Method", "Accounting Settings"]) {
      assert.ok(!plan.entities.includes(e), `${e} stays`);
    }
    assert.ok(plan.children.some((c) => c.entity === "Billing Line"), "billing lines go with their documents");
    assert.ok(plan.unlink.some((l) => l.entity === "Employee" && l.field === "job_applicant"), "the employee's applicant link is emptied");
    assert.ok(plan.attached.includes("Document History") && plan.attached.includes("Signature Request"));

    const withMasters = clearPlan({ masters: true });
    for (const e of ["Customer", "Item", "Employee"]) assert.ok(withMasters.entities.includes(e), `${e} goes with masters`);
    assert.ok(!withMasters.entities.includes("Account"), "the chart of accounts always stays");
  });
});

test("clearing transactions leaves configuration and master data, and restarts numbering", async () => {
  await t.run(async () => {
    const accounts = await count("Account");
    const customers = await count("Customer");
    assert.ok(await count("Journal Entry") > 0, "the trial posted journal entries");
    assert.ok(Number((await loopar.db.getRow("Item", "PLANK", ["stock_qty"])).stock_qty) > 0, "the item has stock");
    assert.ok(await count("Naming Series", { name: "PRJ-#" }), "the project used its series");

    const report = await clearData();

    for (const e of ["Invoice", "Payment", "Journal Entry", "Stock Ledger Entry", "Stock Entry", "Quote", "Project", "Job Applicant"]) {
      assert.equal(await count(e), 0, `${e} is empty`);
    }
    for (const c of ["Billing Line", "Invoice Payment", "Journal Entry Line", "Payment Allocation"]) {
      assert.equal(await count(c), 0, `${c} rows are gone`);
    }
    assert.equal(await count("Signature Request"), 0, "the quote's signature request went with it");
    assert.equal(await count("Comment", { document: "Quote" }), 0, "and its comment");
    assert.equal(await count("Document History", { document: "Invoice" }), 0, "and the invoices' history");
    assert.ok(await count("Document History", { document: "Customer" }) > 0, "the customers keep theirs");

    assert.equal(await count("Account"), accounts, "the chart of accounts stays");
    assert.equal(await count("Customer"), customers, "customers stay");
    assert.equal(await loopar.db.getValue("Employee", "job_applicant", employee), null, "the employee stays, unlinked");
    const item = await loopar.db.getRow("Item", "PLANK", ["stock_qty", "valuation_rate"]);
    assert.deepEqual([Number(item.stock_qty), Number(item.valuation_rate)], [0, 0], "the erp reset the item's stock");

    assert.ok(report.series.includes("PRJ-#"), "the project series restarts");
    assert.equal(await count("Naming Series", { name: "PRJ-#" }), 0);
    assert.equal(await count("Naming Series", { name: "CUST-#" }), 1, "the customer series is kept");
    assert.ok(report.apps.includes("erp"));
    assert.deepEqual(report.warnings, []);

    // Production starts at number one.
    const { createProject } = await erp("projects", "projects.js");
    assert.equal(await createProject({ title: "First real job", customer }), "PRJ-00001");
    const inv = await loopar.newDocument("Invoice", { customer, due_date: "2999-01-01", lines: [{ description: "Real", rate: 10 }] });
    await inv.save();
    assert.match(inv.name, /-0001$/);
  });
});

test("with master data, customers, items and employees go too; configuration still stays", async () => {
  await t.run(async () => {
    const accounts = await count("Account");
    const methods = await count("Payment Method");
    // A position (configuration) billed through its own service item: that item must stay.
    await (await loopar.newDocument("Item", { name: "INSTALL-HOUR", item_name: "Install hour", item_type: "Service", rate: 40 })).save();
    const position = await loopar.newDocument("Job Position", { name: "Installer", active: 1, item: "INSTALL-HOUR" });
    position.__KEEP_NAME__ = true;
    await position.save();

    const report = await clearData({ masters: true });
    for (const e of ["Customer", "Customer Contact", "Employee", "Supplier", "Invoice", "Project"]) {
      assert.equal(await count(e), 0, `${e} is empty`);
    }
    assert.deepEqual((await q()("Item").select("name")).map((r) => r.name), ["INSTALL-HOUR"], "only the item the configuration uses stays");
    assert.equal(await loopar.db.getValue("Job Position", "item", "Installer"), "INSTALL-HOUR", "and the position still points to it");
    assert.equal(report.kept.Item, 1);
    assert.equal(await count("Account"), accounts);
    assert.equal(await count("Payment Method"), methods);
    assert.ok(await loopar.db.getValue("Document Single Values", "value", { document: "Accounting Settings", field: "default_receivable_account" }), "settings stay");
    assert.equal(await count("Naming Series", { name: "CUST-#" }), 0, "the customer series restarts too");
  });
});

test("a required link from a record that stays blocks the clear before anything is written", async () => {
  await t.run(async () => {
    const ref = loopar.getRef("Employee");
    const meta = ref.__FIELD_META__.job_applicant;
    const a = await loopar.newDocument("Job Applicant", { full_name: "Ben", email: "ben@co.test" });
    await a.save();
    await (await loopar.newDocument("Employee", { full_name: "Ben", job_applicant: a.name })).save();
    meta.required = 1; // as if the employee required its applicant
    try {
      await assert.rejects(() => checkClear(), /Employee\.job_applicant → Job Applicant/);
      assert.equal(await count("Job Applicant"), 1, "nothing was deleted");
    } finally {
      delete meta.required;
    }
  });
});

test("the job takes a pre-clear backup first and reports what it removed", async () => {
  await t.run(async () => {
    const qt = await loopar.newDocument("Customer", { customer_name: "Late Co", email: "late@co.test" });
    await qt.save();
  });
  startClearJob({ tenant: t.name, masters: true });
  let job;
  for (let i = 0; i < 200; i++) {
    await new Promise((r) => setTimeout(r, 100));
    job = backupJob(t.name);
    if (job?.finishedAt) break;
  }
  assert.equal(job?.ok, true, job?.error || "the job finished");
  assert.match(job.result.snapshot, /__pre-clear\.tar\.gz/);
  assert.equal(job.result.entities.Customer, 1);
  // The job unplugs the tenant; its next request (here, this) initializes it on the emptied data.
  await getOrCreateTenantInstance(t.name);
  await t.run(async () => assert.equal(await count("Customer"), 0));
});
