import { test } from "node:test";
import assert from "node:assert/strict";
import { shapeReport, periodDays, bucketsOf, changeOf } from "../../packages/loopar/core/global/report-spec.ts";

const days = (range: string, compare: string | null = null, today = "2026-12-26", more = {}) => {
  const { now, before } = periodDays({ field: "d", range, compare, ...more }, today);
  return [now && `${now.from}..${now.to}`, before && `${before.from}..${before.to}`];
};

test("a period, and what it is compared with", () => {
  assert.deepEqual(days("this_month"), ["2026-12-01..2026-12-31", null]);
  // Compared, both stop at the same point.
  assert.deepEqual(days("this_month", "previous"), ["2026-12-01..2026-12-26", "2026-11-01..2026-11-26"]);
  assert.deepEqual(days("this_month", "previous", "2026-03-31"), ["2026-03-01..2026-03-31", "2026-02-01..2026-02-28"]);
  assert.deepEqual(days("last_month", "previous"), ["2026-11-01..2026-11-30", "2026-10-01..2026-10-31"]);
  assert.deepEqual(days("this_quarter", "last_year"), ["2026-10-01..2026-12-26", "2025-10-01..2025-12-26"]);
  assert.deepEqual(days("this_week", "previous"), ["2026-12-21..2026-12-26", "2026-12-14..2026-12-19"]);
  assert.deepEqual(days("last_7_days", "previous"), ["2026-12-20..2026-12-26", "2026-12-13..2026-12-19"]);
  assert.deepEqual(days("last_12_months"), ["2025-12-27..2026-12-26", null]);
  assert.deepEqual(days("yesterday", "previous", "2026-01-01"), ["2025-12-31..2025-12-31", "2025-12-30..2025-12-30"]);
  assert.deepEqual(days("today", "last_year", "2028-02-29"), ["2028-02-29..2028-02-29", "2027-02-28..2027-02-28"]);
  assert.deepEqual(days("custom", "previous", "2026-12-26", { from: "2026-02-10", to: "2026-02-19" }), ["2026-02-10..2026-02-19", "2026-01-31..2026-02-09"]);
  assert.deepEqual(days("all"), [null, null]);
});

test("its buckets, and how much a value changed", () => {
  assert.deepEqual(bucketsOf({ from: "2026-11-15", to: "2027-01-02" }, "month"), ["2026-11", "2026-12", "2027-01"]);
  assert.equal(bucketsOf({ from: "2020-01-01", to: "2026-01-01" }, "day"), null);
  assert.equal(changeOf(120, 100), 0.2);
  assert.equal(changeOf(-50, -100), 0.5);
  assert.equal(changeOf(10, 0), null);
});

test("the shape: defaults in, unknown properties out, and what is wrong said", () => {
  const { report, problems } = shapeReport({ entity: "Order", sql: "drop", groups: ["customer"], chart: "" });
  assert.deepEqual(problems, []);
  assert.deepEqual(report, { entity: "Order", groups: [{ field: "customer" }], values: [{ key: "records", fn: "count" }], chart: "bar" });

  const wrong = (raw: any) => shapeReport({ entity: "Order", ...raw }).problems.join(" ");
  assert.match(wrong({ groups: ["a", "b", "c"] }), /up to 2/);
  assert.match(wrong({ groups: ["a; drop table x"] }), /not a field/);
  assert.match(wrong({ groups: ["a.b.c.d.e"] }), /not a field/);
  assert.match(wrong({ values: [{ key: "x", fn: "exec", field: "a" }] }), /fn is one of/);
  assert.match(wrong({ values: [{ key: "x_total", fn: "count" }, { key: "y", formula: "1 + 1" }] }), /doesn't end/);
  assert.match(wrong({ values: [{ key: "x", formula: "1" }] }), /works with other values/);
  assert.match(wrong({ period: { field: "d", range: "custom", from: "2026-02-30", to: "2026-03-01" } }), /YYYY-MM-DD/);
  assert.match(wrong({ sort: { by: "nope" } }), /sorts by/);
  assert.match(shapeReport(null).problems.join(" "), /entity/);
});

test("a key that can't be is written as it can, unless a formula uses it", () => {
  const raw = { entity: "Sale", values: [{ key: "Ventas_total", fn: "sum", field: "total" }], sort: { by: "Ventas_total" } };
  const { report, problems } = shapeReport(raw);
  assert.deepEqual([problems, report.values[0].key, report.sort], [[], "ventas", { by: "ventas", dir: "desc" }]);
  assert.equal(raw.sort.by, "Ventas_total");
  assert.match(shapeReport({ ...raw, values: [...raw.values, { key: "x", formula: "Ventas_total / 2" }] }).problems.join(), /snake_case/);
});
