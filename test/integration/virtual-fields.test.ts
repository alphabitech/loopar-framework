import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";

/*
 * Virtual fields (`data.virtual`): no column, computed on every read.
 * Probe Node.total is filled by the model's static getter from the entries
 * posted to the node and to the nodes under it. (erp's Account.balance from
 * the ledger: apps/erp/test/account-balance.test.ts.)
 */

const MODEL = `
import { BaseDocument, loopar } from "loopar";

export default class ProbeNode extends BaseDocument {
  /** Sum of the entries of the node and of every node under it. */
  static async getTotal(rows) {
    const [entries, nodes] = await Promise.all([
      loopar.db.qx()("Probe Entry").select("node", "amount"),
      loopar.db.qx()("Probe Node").select("name", "parent_node"),
    ]);
    const byName = new Map(nodes.map((n) => [n.name, n]));
    const sum = {};
    for (const { node, amount } of entries) {
      const seen = new Set();
      for (let cur = byName.get(node); cur && !seen.has(cur.name); cur = cur.parent_node ? byName.get(cur.parent_node) : null) {
        seen.add(cur.name);
        sum[cur.name] = (sum[cur.name] || 0) + Number(amount);
      }
    }
    return Object.fromEntries(rows.map((row) => [row.name, sum[row.name] || 0]));
  }
}
`;

let t;
before(async () => {
  t = await bootTestTenant({
    entities: {
      "Probe Node": {
        fields: [
          { name: "label" },
          { name: "parent_node", element: "connection", options: "Probe Node" },
          { name: "total", format: "decimal", virtual: 1, in_list_view: 1 },
          { name: "description", element: "textarea" },
        ],
        files: { "probe-node.js": MODEL },
      },
      "Probe Entry": {
        fields: [
          { name: "node", element: "connection", options: "Probe Node" },
          { name: "amount", format: "decimal" },
        ],
      },
    },
  });
  await t.run(async () => {
    for (const [name, parent_node] of [["assets", null], ["cash", "assets"], ["bank", "assets"], ["equity", null]]) {
      await (await loopar.newDocument("Probe Node", { name, label: name, parent_node })).save();
    }
    let n = 0;
    for (const [node, amount] of [["cash", 500], ["equity", 500], ["bank", 120], ["cash", -120]]) {
      await (await loopar.newDocument("Probe Entry", { name: `e${++n}`, node, amount })).save();
    }
  });
});
after(async () => { await t?.teardown(); });

test("a virtual field keeps no column and is not a stored field of the ref", async () => {
  await t.run(async () => {
    const columns = [...(await loopar.db.getTableColumns("Probe Node")).values()].map((c) => c.name);
    assert.ok(columns.includes("parent_node"));
    assert.ok(!columns.includes("total"));
    const ref = loopar.getRef("Probe Node");
    assert.ok(!ref.__FIELDS__.includes("total"));
    assert.deepEqual(ref.__VIRTUAL__, { total: null });
    assert.ok(!("total" in (ref.__FORMULAS__ || {})));
  });
});

test("tree rows carry the total", async () => {
  await t.run(async () => {
    const doc = await loopar.newDocument("Probe Node");
    const { rows } = await doc.treeRows();
    const by = Object.fromEntries(rows.map((r) => [r.name, r.total]));
    assert.equal(by.cash, 380);
    assert.equal(by.bank, 120);
    assert.equal(by.assets, 500);           // a group: the sum of the nodes under it
    assert.equal(by.equity, 500);

    // The record's own form shows the same total.
    const assets = await loopar.getDocument("Probe Node", "assets");
    assert.equal(Number((await assets.rawValues()).total), 500);
  });
});

test("list rows and the record carry it too; saving never writes it", async () => {
  await t.run(async () => {
    const list = await (await loopar.newDocument("Probe Node")).getList({ fields: ["name", "total"], q: { name: "cash" }, rowsOnly: true });
    assert.equal(list.rows.find((r) => r.name === "cash")?.total, 380);

    const cash = await loopar.getDocument("Probe Node", "cash");
    assert.equal(Number((await cash.rawValues()).total), 380);
    cash.description = "Petty cash";
    cash.total = 999999;                       // ignored: never stored
    await cash.save();
    const again = await loopar.getDocument("Probe Node", "cash");
    assert.equal(again.description, "Petty cash");
    assert.equal(Number((await again.values()).total), 380);
  });
});

test("filtering or sorting by a virtual field is ignored, not an SQL error", async () => {
  await t.run(async () => {
    const doc = await loopar.newDocument("Probe Node");
    const list = await doc.getList({ q: { total: "380" }, sort: [{ field: "total", dir: "desc" }], rowsOnly: true });
    assert.ok(list.rows.length > 1);
  });
});

test("static getters: one call for all the rows; one virtual can use another", async () => {
  await t.run(async () => {
    const doc = await loopar.newDocument("Probe Node");
    const Node = doc.constructor;
    const ref = loopar.getRef("Probe Node");
    const saved = ref.__VIRTUAL__;
    let calls = 0;
    const original = Node.getTotal;
    Node.getTotal = async function (rows) { calls++; return original.call(this, rows); };
    // A model virtual that reads another through its static, and a formula over a model virtual.
    Node.getDoubleTotal = async function (rows) {
      const total = await this.getTotal(rows);
      return Object.fromEntries(Object.entries(total as Record<string, number>).map(([name, value]) => [name, value * 2]));
    };
    ref.__VIRTUAL__ = { ...saved, double_total: null, total_plus_one: "total + 1" };
    try {
      const { rows } = await doc.treeRows();
      assert.equal(calls, 1, "one call for the whole tree");
      assert.equal(rows.find((r) => r.name === "cash").total, 380);

      calls = 0;
      const list = await doc.getList({ fields: ["name", "double_total", "total_plus_one"], q: { name: "cash" }, rowsOnly: true });
      const row = list.rows.find((r) => r.name === "cash");
      assert.equal(row.double_total, 760);
      assert.equal(row.total_plus_one, 381, "the model virtual a formula reads is computed even if not asked");
    } finally {
      ref.__VIRTUAL__ = saved;
      Node.getTotal = original;
      delete Node.getDoubleTotal;
    }
  });
});

test("no static getter: the virtual field is null", async () => {
  await t.run(async () => {
    const ref = loopar.getRef("Probe Node");
    const saved = ref.__VIRTUAL__;
    ref.__VIRTUAL__ = { ...saved, nothing_here: null };
    try {
      const rows = [{ name: "cash" }, { name: null }];
      await (await loopar.newDocument("Probe Node")).applyVirtualValues(rows, ["nothing_here", "total"]);
      assert.deepEqual(rows, [{ name: "cash", nothing_here: null, total: 380 }, { name: null, nothing_here: null, total: null }]);
    } finally {
      ref.__VIRTUAL__ = saved;
    }
  });
});

test("self: in a form the getter gets the document and may answer its value directly", async () => {
  await t.run(async () => {
    const Node = (await loopar.newDocument("Probe Node")).constructor;
    const original = Node.getTotal;
    const seen = [];
    Node.getTotal = async function (rows, self) {
      seen.push(self ? `self:${self.name}` : `rows:${rows.length}`);
      if (self) return 42;                       // the record's value
      return original.call(this, rows);          // the map, for lists
    };
    try {
      const cash = await loopar.getDocument("Probe Node", "cash");
      assert.equal(Number((await cash.rawValues()).total), 42);
      const { rows } = await (await loopar.newDocument("Probe Node")).treeRows();
      assert.equal(rows.find((r) => r.name === "cash").total, 380);
      assert.deepEqual(seen.map((s) => s.split(":")[0]), ["self", "rows"]);
      assert.equal(seen[0], "self:cash");
    } finally {
      Node.getTotal = original;
    }
  });
});
