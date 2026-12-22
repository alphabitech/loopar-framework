import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { parseDeskFilter, deskElementData } from "../../packages/loopar/core/document/dashboard.ts";

/**
 * Filters of the dashboard elements: equalities, the operators of the list
 * filters (`"field.op": value`) and date tokens; quick lists sorted by a field.
 */
const pad = (n) => String(n).padStart(2, "0");
const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const now = new Date();
const today = day(now);
const lastMonth = day(new Date(now.getFullYear(), now.getMonth() - 1, 15));
const monthStart = day(new Date(now.getFullYear(), now.getMonth(), 1));

let t;
before(async () => {
  t = await bootTestTenant({
    entities: {
      "Probe Bill": { fields: [
        { name: "status", element: "select", options: "Draft\nSent\nPaid\nOverdue" },
        { name: "amount", format: "decimal" },
        { name: "bill_date", element: "date" },
      ] },
    },
  });
  await t.run(async () => {
    const bills = [["B1", "Sent", 100, today], ["B2", "Overdue", 40, lastMonth], ["B3", "Paid", 25, today], ["B4", "Draft", 1000, today]];
    for (const [name, status, amount, bill_date] of bills) await (await loopar.newDocument("Probe Bill", { name, status, amount, bill_date })).save();
  });
});
after(async () => { await t?.teardown(); });

const card = (node, filter, extra = {}) => ({ node, element: "number_card", data: { entity: "Probe Bill", aggregate: "sum", field: "amount", filter: JSON.stringify(filter), ...extra } });

/** Data of the element `node` of a dashboard made of `structure`, as the Administrator sees it. */
const element = (node, structure) => deskElementData(JSON.stringify(structure), node, "Administrator");

test("operators of the list filters", () => t.run(async () => {
  assert.equal((await element("in", [card("in", { "status.in": "Sent,Overdue" })]) as any).value, 140);
  assert.equal((await element("ne", [card("ne", { "status.ne": "Draft" })]) as any).value, 165);
  assert.equal((await element("gte", [card("gte", { "amount.gte": 40, "status.nin": "Draft" })]) as any).value, 140);
}));

test("date tokens, with days added or taken", () => t.run(async () => {
  assert.equal((await element("month", [card("month", { "bill_date.gte": "@month_start", "status.ne": "Draft" })]) as any).value, 125);
  assert.equal((await element("range", [card("range", { "bill_date.between": "@today-60..@today", "status": "Overdue" })]) as any).value, 40);
  const ref = loopar.getRef("Probe Bill");
  assert.deepEqual(parseDeskFilter({ "bill_date.gte": "@month_start" }, ref).ops[0].filter.value, monthStart);
}));

test("unknown fields and operators that don't fit are dropped", () => t.run(async () => {
  const ref = loopar.getRef("Probe Bill");
  const parsed = parseDeskFilter({ "nope.in": "a", "bill_date.like": "x", status: "Sent" }, ref);
  assert.deepEqual(parsed, { equal: { status: "Sent" }, ops: [] });
}));

test("a quick list follows its sort field", () => t.run(async () => {
  const list = { node: "list", element: "quick_list", data: { entity: "Probe Bill", fields: "amount", sort: "amount desc", filter: "{\"status.ne\":\"Draft\"}" } };
  assert.deepEqual(((await element("list", [list])) as any).rows.map((r) => r.name), ["B1", "B2", "B3"]);
}));
