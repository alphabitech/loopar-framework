// What a public page (collection, collection_view) gets of a record.
import { test } from "node:test";
import assert from "node:assert/strict";
import { publicRecord } from "loopar/core/document/public-record";

test("the username that created the record is left out", () => {
  const row = { name: "a", title: "A", tags: "x, y,,", __created_at__: "2026-01-01", __created_by__: "Administrator" };
  assert.deepEqual(publicRecord(row), { name: "a", title: "A", tags: ["x", "y"], __created_at__: "2026-01-01" });
  assert.equal(row.__created_by__, "Administrator", "the row itself is not changed");
});

test("no record stays as it is", () => {
  assert.equal(publicRecord(null), null);
  assert.equal(publicRecord(undefined), undefined);
});
