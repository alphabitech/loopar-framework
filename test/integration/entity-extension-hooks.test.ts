import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loopar, requestContext } from "loopar";
import { bootTestTenant } from "loopar/testing";

/*
 * Entity extensions (core/document/entity-extensions.ts), the options an
 * extension declares about its base:
 *   - `extension_list: "extended"`: its list shows only the base records
 *     that have it (the others are not its records);
 *   - `extension_tab: "own"`: its form opens on its own tab;
 *   - `beforeBaseSave(baseDoc, { isNew })` on its model writes into the base
 *     record before it is saved, and its own save gets the saved base
 *     (`__BASE_DOC__`).
 * (An app's use of them: apps/flooring/test/quote-flow.test.ts.)
 */

const MODEL = `
import { BaseDocument } from "loopar";

export default class ProbeEstimate extends BaseDocument {
  /** The estimate prices the order: the order's total comes from it. */
  async beforeBaseSave(order, { isNew }) {
    order.total = Number(this.hours || 0) * 50;
    if (isNew) order.title = order.title || "Priced order";
  }

  async beforeSave() {
    if (this.__BASE_DOC__) this.priced_total = this.__BASE_DOC__.total;
  }
}
`;

let t, ext;
const q = () => loopar.db.qx();
const as = (fn?) => t.run(() => requestContext.run({ ...requestContext.getStore(), req: ({ __authUserName__: "Administrator", headers: {}, cookies: {} } as any) }, fn));
const flat = (nodes?) => nodes.flatMap((n) => [n, ...flat(n.elements || [])]);

before(async () => {
  t = await bootTestTenant({
    entities: {
      "Probe Order": {
        data_kind: "transaction",
        fields: [{ name: "title" }, { name: "total", format: "decimal" }],
      },
      "Probe Estimate": {
        data_kind: "transaction",
        extends_entity: "Probe Order",
        extends_field: "probe_order",
        extension_label: "Estimate",
        extension_list: "extended",
        extension_tab: "own",
        fields: [
          { name: "probe_order", element: "connection", options: "Probe Order" },
          { name: "hours", format: "decimal" },
          { name: "priced_total", format: "decimal" },
        ],
        files: { "probe-estimate.js": MODEL },
      },
    },
  });
  ext = await import(path.join(process.cwd(), "packages", "loopar", "core", "document", "entity-extensions.ts"));
});
after(async () => { await t?.teardown(); });

test("an extension declares its list and first tab", async () => {
  await as(async () => {
    const info = await ext.extensionInfo("Probe Estimate");
    assert.deepEqual([info.base, info.list, info.first], ["Probe Order", "extended", "own"]);
    const form = await ext.extensionForm(info, null);
    const tabs = flat(JSON.parse(form.Entity.doc_structure)).filter((n) => n.element === "tab").map((n) => n.data.label);
    assert.deepEqual(tabs, ["Estimate", "General"]);
    assert.ok(!flat(JSON.parse(form.Entity.doc_structure)).some((n) => n.data?.name === "extension_enabled"), "always on: no switch");
  });
});

test("the extension writes into its base before it is saved, and gets the saved base", async () => {
  await as(async () => {
    const info = await ext.extensionInfo("Probe Estimate");
    const name = await ext.saveExtensionForm(info, null, { hours: 3, probe_order__name: "PO-1", probe_order__title: "" });
    const order = await q()("Probe Order").where({ name }).first();
    assert.deepEqual([Number(order.total), order.title], [150, "Priced order"]);
    const estimate = await q()("Probe Estimate").where({ name }).first();
    assert.deepEqual([estimate.probe_order, Number(estimate.priced_total)], [name, 150]);

    await ext.saveExtensionForm(info, name, { hours: 4 });
    assert.equal(Number((await q()("Probe Order").where({ name }).first()).total), 200);
    assert.equal(Number((await q()("Probe Estimate").where({ name }).first()).priced_total), 200);
  });
});

test("a list of extended records shows only the base records that have the extension", async () => {
  await as(async () => {
    const info = await ext.extensionInfo("Probe Estimate");
    const extended = await ext.saveExtensionForm(info, null, { hours: 1, probe_order__name: "PO-2" });
    const plain = await loopar.newDocument("Probe Order", { name: "PO-3", title: "No estimate" });
    await plain.save();
    const names = (await ext.extensionList(info, { rowsOnly: true })).rows.map((r) => r.name);
    assert.ok(names.includes(extended));
    assert.ok(!names.includes(plain.name));
  });
});
