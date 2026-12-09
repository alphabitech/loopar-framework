import { test } from "node:test";
import assert from "node:assert/strict";
import { requestContext } from "../../packages/loopar/core/server/router/request-context.ts";
import { listFilters, listPage, listSort, isListTarget, clampPage } from "../../packages/loopar/core/document/list-state.ts";

const inRequest = (document?, query?, fn?) =>
  requestContext.run({ req: ({ query, __CONTROLLER__: { document } } as any) }, fn);

test("listFilters(): every non-control query param is a filter, as a raw string", () => {
  inRequest("Customer", { name: "juan", code: "00123", page: "2", preloaded: "true", workspace: "desk", report: "city", report_values: "sum.total", report_chart: "line" }, () => {
    assert.deepEqual(listFilters("Customer"), { name: "juan", code: "00123" });
  });
});

test("listFilters(): empty values are dropped, repeated params keep the last value", () => {
  inRequest("Customer", { name: "  ", city: ["Boston", "Lynn"] }, () => {
    assert.deepEqual(listFilters("Customer"), { city: "Lynn" });
  });
});

test("listFilters(): exclude removes page-specific params (module page `type`)", () => {
  inRequest("Module", { type: "Entity", name: "user" }, () => {
    assert.deepEqual(listFilters("Module", { exclude: ["type"] }), { name: "user" });
  });
});

test("listFilters(): filters with an operator pass as they come; a data action leaves its own params out", () => {
  inRequest("Invoice", { "total.gte": "1000", "due_date.between": "2026-11-01..2026-11-30", board: "Open" }, () => {
    assert.deepEqual(listFilters("Invoice", { exclude: ["board"] }), { "total.gte": "1000", "due_date.between": "2026-11-01..2026-11-30" });
  });
});

test("list state applies only to the entity the request targets", () => {
  inRequest("Invoice", { name: "x", page: "3" }, () => {
    assert.deepEqual(listFilters("Document History"), {});
    assert.equal(listPage("Document History"), 1);
    assert.equal(listPage("Invoice"), 3);
  });
});

test("listPage(): invalid or missing page is 1; outside a request everything is clean", () => {
  inRequest("Customer", { page: "abc" }, () => assert.equal(listPage("Customer"), 1));
  inRequest("Customer", { page: "-4" }, () => assert.equal(listPage("Customer"), 1));
  assert.equal(listPage("Customer"), 1);
  assert.deepEqual(listFilters("Customer"), {});
});

test("clampPage(): out-of-range pages land on the last page, never below 1", () => {
  assert.equal(clampPage(9, 3), 3);
  assert.equal(clampPage(2, 0), 1);
  assert.equal(clampPage(0, 5), 1);
  assert.equal(clampPage(2, 5), 2);
});

test("listSort(): `?sort=plan,-status` is the list order and never a filter", () => {
  inRequest("Customer", { city: "Lynn", sort: "city,-name" }, () => {
    assert.deepEqual(listSort("Customer"), [{ field: "city", dir: "asc" }, { field: "name", dir: "desc" }]);
    assert.deepEqual(listFilters("Customer"), { city: "Lynn" });
    assert.equal(listSort("Document History"), null);
    assert.equal(isListTarget("Customer"), true);
    assert.equal(isListTarget("Document History"), false);
  });
  inRequest("Customer", { sort: "city,city,drop table;--" }, () => assert.deepEqual(listSort("Customer"), [{ field: "city", dir: "asc" }]));
  inRequest("Customer", { sort: " " }, () => assert.equal(listSort("Customer"), null));
  assert.equal(listSort("Customer"), null);
});
