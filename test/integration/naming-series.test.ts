import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";

/**
 * Naming series: the next number is reserved with a compare-and-swap on the
 * counter, so concurrent saves (in one core or in several, config/core.json
 * `instances`) never get the same name.
 */
let t;
before(async () => {
  t = await bootTestTenant({
    entities: { "Probe Ticket": { data_kind: "transaction", naming_series: "TCK-.####", fields: [{ name: "subject" }] } },
  });
});
after(async () => { await t?.teardown(); });

test("concurrent saves take consecutive, distinct names", async () => {
  await t.run(async () => {
    const docs = await Promise.all(Array.from({ length: 12 }, async (_, i) => {
      const doc = await loopar.newDocument("Probe Ticket", { subject: `s${i}` });
      await doc.save();
      return doc.name;
    }));
    assert.equal(new Set(docs).size, 12);
    assert.deepEqual([...docs].sort(), Array.from({ length: 12 }, (_, i) => `TCK-${String(i + 1).padStart(4, "0")}`));
  });
});

test("a counter changed by someone else in between is read again, not overwritten", async () => {
  await t.run(async () => {
    // Another core took 13…20 after this one last read the counter.
    await loopar.db.qx()("Naming Series").where({ name: "TCK-#" }).update({ current: 20 });
    const doc = await loopar.newDocument("Probe Ticket", { subject: "after" });
    await doc.save();
    assert.equal(doc.name, "TCK-0021");
    const row = await loopar.db.qx()("Naming Series").where({ name: "TCK-#" }).first("current");
    assert.equal(Number(row.current), 21);
  });
});
