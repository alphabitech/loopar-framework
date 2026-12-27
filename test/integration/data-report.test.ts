import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar, PermissionManager, SCOPE, reportResult, checkReport } from "loopar";
import { bootTestTenant } from "loopar/testing";

/**
 * Data reports (global/report-spec.ts, core/document/report-data.ts): figures
 * across linked records and child rows, comparisons and formulas, always as
 * the one who asks may see them.
 */
let t;
let user = "Administrator";
const day = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

before(async () => {
  t = await bootTestTenant({
    entities: {
      "Probe Zone": { fields: [{ name: "manager" }] },
      "Probe Buyer": { title_fields: "title", fields: [{ name: "title" }, { name: "zone", element: "connection", options: "Probe Zone" }, { name: "credit", format: "currency" }, { name: "pin", element: "password" }] },
      "Probe Good": { fields: [{ name: "kind", element: "select", options: "floor:Floors\nwall:Walls" }] },
      "Probe Order Line": { is_child: 1, fields: [{ name: "good", element: "connection", options: "Probe Good" }, { name: "qty", format: "decimal" }, { name: "amount", format: "currency" }, { name: "cost", format: "currency" }] },
      "Probe Order": { data_kind: "transaction", fields: [
        { name: "buyer", element: "connection", options: "Probe Buyer" }, { name: "order_date", element: "date" }, { name: "seen_at", element: "date_time" },
        { name: "status", element: "select", options: "Open\nPaid\nVoid" }, { name: "urgent", element: "switch" }, { name: "total", format: "currency" },
        { name: "lines", element: "form_table", options: "Probe Order Line" },
      ] },
      // It uses the same rows: they must not mix.
      "Probe Offer": { fields: [{ name: "lines", element: "form_table", options: "Probe Order Line" }] },
    },
  });
  await t.run(async () => {
    loopar.auth.user = () => user;
    const save = async (entity, data) => { const d = await loopar.newDocument(entity, data); await d.save(); return d; };
    await save("Probe Zone", { name: "North", manager: "Eva" });
    await save("Probe Zone", { name: "South", manager: "Leo" });
    await save("Probe Buyer", { name: "b1", title: "Ana, S.A.", zone: "North", credit: 100 });
    await save("Probe Buyer", { name: "b2", title: "Bruno", zone: "South", credit: 50 });
    await save("Probe Good", { name: "Oak", kind: "floor" });
    await save("Probe Good", { name: "Paint", kind: "wall" });
    const order = (name, buyer, order_date, status, lines, more = {}) => save("Probe Order", {
      name, buyer, order_date, status, total: lines.reduce((a, l) => a + l[2], 0), seen_at: `${order_date} 10:30:00`, ...more,
      lines: lines.map(([good, qty, amount, cost]) => ({ good, qty, amount, cost })),
    });
    await order("o1", "b1", day(0), "Paid", [["Oak", 2, 200, 120], ["Paint", 1, 50, 20]], { urgent: 1 });
    await order("o2", "b2", day(-1), "Paid", [["Oak", 1, 100, 60]]);
    await order("o3", "b1", day(-8), "Open", [["Oak", 1, 100, 60]]);
    user = "ana";
    await order("o4", "b2", day(-2), "Void", [["Paint", 9, 900, 1]]);
    user = "Administrator";
    const gone = await order("o5", "b1", day(0), "Paid", [["Oak", 99, 9999, 1]]);
    await gone.delete();
    await save("Probe Offer", { name: "f1", lines: [{ good: "Oak", qty: 50, amount: 5000, cost: 1 }] });
  });
});
after(async () => { await t?.teardown(); });

const run = async (raw, who = "Administrator"): Promise<any> => {
  const r: any = await reportResult(raw, who);
  assert.equal(r.issue, undefined);
  return r;
};
const table = (r, key) => Object.fromEntries(r.rows.map((x) => [x.keys.map((k, i) => x.labels[i] ?? k).join("/"), x.values[key]]));
const sales = { key: "sales", fn: "sum", field: "amount" };
const lines = { entity: "Probe Order Line", of: "Probe Order" };

test("child rows by a field of what they link to, filtered by their record", () => t.run(async () => {
  const r = await run({ ...lines, filters: { "parent.status.ne": "Void" }, groups: ["good.kind"], values: [sales, { key: "cost", fn: "sum", field: "cost" }, { key: "margin", formula: "(sales - cost) / sales", format: "percent" }, { key: "share", formula: "sales / sales_total", format: "percent" }] });
  assert.deepEqual(table(r, "sales"), { Floors: 400, Walls: 50 });
  assert.equal(r.rows[0].values.margin, 0.4);
  assert.equal(r.rows[1].values.share.toFixed(4), (50 / 450).toFixed(4));
  // The margin of the whole, not the sum of the margins.
  assert.equal(r.totals.values.margin.toFixed(4), ((450 - 260) / 450).toFixed(4));
  assert.equal(r.values[0].format, "currency");
  assert.equal(r.list, undefined);
}));

test("two links away, two groups, and different values counted once", () => t.run(async () => {
  const r = await run({ ...lines, filters: { "parent.status.in": ["Paid", "Open"] }, groups: ["parent.buyer.zone", "good"], values: [sales, { key: "buyers", fn: "count_distinct", field: "parent.buyer" }, { key: "goods", fn: "count_distinct", field: "good" }] });
  assert.deepEqual(table(r, "sales"), { "North/Oak": 300, "North/Paint": 50, "South/Oak": 100 });
  assert.deepEqual([r.totals.values.buyers, r.totals.values.goods], [2, 2]);
  assert.equal(r.rows[0].values.buyers, 1);
}));

test("compared with the period before, day by day and with what disappeared", () => t.run(async () => {
  const period = { field: "order_date", range: "last_7_days", compare: "previous" };
  const values = [{ key: "total", fn: "sum", field: "total" }, { key: "growth", formula: "(total - total_before) / total_before", format: "percent" }];
  const byBuyer = await run({ entity: "Probe Order", filters: { status: ["Paid", "Open"] }, period, groups: ["buyer"], values });
  assert.deepEqual(byBuyer.rows.map((x) => [x.labels[0], x.values.total, x.before.total]), [["Ana, S.A.", 250, 100], ["Bruno", 100, 0]]);
  assert.equal(byBuyer.rows[0].values.growth, 1.5);
  assert.equal(byBuyer.rows[0].before.growth, null);
  assert.deepEqual([byBuyer.totals.values.total, byBuyer.totals.before.total], [350, 100]);

  const byDay = await run({ entity: "Probe Order", filters: { status: ["Paid", "Open"] }, period, groups: [{ field: "order_date", grain: "day" }], values: [values[0]] });
  assert.equal(byDay.rows.length, 7);
  assert.deepEqual(byDay.rows.slice(-2).map((x) => [x.keys[0], x.values.total, x.before.total]), [[day(-1), 100, 100], [day(0), 250, 0]]);
  assert.equal(byDay.rows[0].values.total, 0);
}));

test("a date with time groups by day; the list behind it keeps the same filters", () => t.run(async () => {
  const r = await run({ entity: "Probe Order", filters: { "urgent": false }, period: { field: "seen_at", range: "last_30_days" }, groups: [{ field: "seen_at", grain: "day" }] });
  assert.equal(r.totals.values.records, 3);
  assert.equal(r.rows.length, 30);
  assert.deepEqual(r.list, { entity: "Probe Order", params: { "urgent.eq": "0", "seen_at.between": `${day(-29)}..${day(0)}` } });
}));

test("only the first ones: the rest is added up, and nothing is lost", () => t.run(async () => {
  const r = await run({ entity: "Probe Order", groups: ["name"], values: [{ key: "total", fn: "sum", field: "total" }, { key: "buyers", fn: "count_distinct", field: "buyer" }], limit: 1 });
  assert.deepEqual(table(r, "total"), { o4: 900 });
  assert.deepEqual([r.rest.count, r.rest.values.total, r.rest.values.buyers, r.totals.values.total], [3, 450, 2, 1350]);
}));

test("what doesn't fit is said: repeated sums, secrets, unknown fields and values", () => t.run(async () => {
  const why = (raw) => checkReport(raw, "Administrator").problems.join(" ");
  assert.match(why({ ...lines, values: [{ key: "x", fn: "sum", field: "parent.total" }] }), /add up once per Probe Order Line/);
  assert.match(why({ entity: "Probe Order", values: [{ key: "x", fn: "sum", field: "buyer.credit" }] }), /add up once/);
  assert.match(why({ entity: "Probe Buyer", groups: ["pin"] }), /no field "pin"/);
  assert.match(why({ entity: "Probe Order", groups: ["status.x"] }), /isn't a link/);
  assert.match(why({ entity: "Probe Order", filters: { status: "Payed" } }), /isn't among its values \(Open, Paid, Void\)/);
  assert.match(why({ entity: "Probe Order Line" }), /say whose with `of` \(.*Probe Order/);
  assert.match(why({ entity: "Probe Order", values: [{ key: "a", fn: "count" }, { key: "b", formula: "a - a_before" }] }), /period with compare/);
  assert.match(why({ entity: "User", groups: ["password"] }), /no field/);
  assert.match(why({ entity: "Nope" }), /isn't an entity/);
}));

test("each one sees what they may see, whoever made the report", () => t.run(async () => {
  const real = PermissionManager.scope;
  const scopes: Record<string, string | null> = {};
  PermissionManager.scope = ((document, action, who) => (who === "ana" && action === "list" ? scopes[document] ?? null : real.call(PermissionManager, document, action, who))) as any;
  try {
    const report = { ...lines, groups: ["parent.buyer.zone"], values: [sales] };
    assert.deepEqual(await reportResult(report, "ana"), { denied: ["Probe Order", "Probe Buyer"] });
    scopes["Probe Order"] = SCOPE.PORTAL;
    scopes["Probe Buyer"] = SCOPE.ALL;
    assert.deepEqual(await reportResult(report, "ana"), { denied: ["Probe Order"] });
    // Her own orders only.
    scopes["Probe Order"] = SCOPE.OWN;
    const hers = await run(report, "ana");
    assert.deepEqual([table(hers, "sales"), hers.own], [{ South: 900 }, ["Probe Order"]]);
    // A buyer that isn't hers reads as nobody; her order still counts.
    scopes["Probe Buyer"] = SCOPE.OWN;
    assert.deepEqual(table(await run(report, "ana"), "sales"), { "": 900 });
  } finally { PermissionManager.scope = real; }
}));
