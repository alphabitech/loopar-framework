import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar, requestContext } from "loopar";
import { bootTestTenant } from "loopar/testing";
import DashboardController from "../../apps/loopar/modules/core/entities/dashboard/dashboard-controller.ts";
import ModuleController from "../../apps/loopar/modules/core/entities/module/module-controller.ts";
import { up, designOf } from "../../apps/loopar/migrations/0004-dashboards-are-designed.ts";

/**
 * Dashboards people create in the desk: records designed with the same
 * elements as an app's own dashboards, listed in the page of their module.
 */
let t;
before(async () => {
  t = await bootTestTenant({ entities: { "Probe Sale": { fields: [{ name: "status" }] } } });
  await t.run(async () => {
    for (const [name, status] of [["S1", "Open"], ["S2", "Open"], ["S3", "Paid"]]) await (await loopar.newDocument("Probe Sale", { name, status })).save();
  });
});
after(async () => { await t?.teardown(); });

const design = [
  { node: "txt", element: "markdown", data: { value: "**Hello**" } },
  { node: "row", element: "row", data: { layout: "[100]" }, elements: [
    { node: "col", element: "col", data: {}, elements: [
      { node: "open", element: "number_card", data: { label: "Open", entity: "Probe Sale", filter: "{\"status\":\"Open\"}" } },
    ] },
  ] },
];

/** The controller's `view`, with `user` and `query`. */
async function view(Controller, document, name, { user = "Administrator", query = {} }: Record<string, any> = {}) {
  const c: any = new Controller({ document, action: "view", name, method: "GET", query, data: {} } as any);
  let page;
  c.render = (list, extra) => (page = { ...list, ...extra });
  const auth: any = loopar.auth, own = Object.hasOwn(auth, "user"), previous = auth.user;
  auth.user = () => user;
  try {
    const out = await requestContext.run({ tenant: { name: t.name }, req: ({ query, __CONTROLLER__: { document } } as any) }, () => c.actionView());
    return page || out;
  } finally { own ? (auth.user = previous) : delete auth.user; }
}

test("a dashboard is created with its design and opens rendering it", () => t.run(async () => {
  await (await loopar.newDocument("Dashboard", { name: "Probe Board", module: t.app, in_sidebar: 1, doc_structure: JSON.stringify(design) })).save();

  const page: any = await view(DashboardController, "Dashboard", "Probe Board");
  const structure = JSON.parse(page.Entity.doc_structure);
  assert.equal(page.Entity.name, "Dashboard");
  assert.equal(page.Entity.module, t.app, "its trail is its module's");
  assert.match(structure[0].data.value, /<strong>Hello<\/strong>/);
  assert.equal(structure[1].elements[0].elements[0].element, "number_card");
}));

test("its elements read their data by node, as the viewer may see it", () => t.run(async () => {
  assert.equal(((await view(DashboardController, "Dashboard", "Probe Board", { query: { element: "open" } })) as any).value, 2);
  assert.deepEqual(await view(DashboardController, "Dashboard", "Probe Board", { query: { element: "nope" } }), { issue: "Element not found" });
  assert.deepEqual(await view(DashboardController, "Dashboard", "Probe Board", { user: "nobody@example.com", query: { element: "open" } }), { denied: true });
}));

test("the page of its module and the sidebar of its app list it", () => t.run(async () => {
  const page: any = await view(ModuleController, "Module", t.app);
  assert.deepEqual(page.rows.filter((r) => r.__section__ === "dashboards").map((r) => [r.type, r.name]), [["Dashboard", "Probe Board"]]);
  const { sidebarDashboards } = await import("loopar");
  assert.deepEqual((await sidebarDashboards("Administrator"))[t.app], [{ name: "Probe Board", description: "" }]);
}));

test("it belongs to the site: the app's installer doesn't ship it", () => t.run(async () => {
  await (await loopar.getDocument("App", t.app)).buildInstaller();
  const { fileManage } = await import("loopar");
  const { documents } = await fileManage.getConfigFile("installer", loopar.makePath("apps", t.app));
  assert.equal("Dashboard:Probe Board" in documents, false);
}));

test("items become rows as wide as they were", () => {
  const chart = (width) => ({ item_type: "chart", chart: "C", width });
  const rows = designOf(1, [chart("8"), chart("4"), { item_type: "number", entity: "Probe Sale", aggregate: "count", width: "3" }]);
  assert.deepEqual(rows.map((r) => JSON.parse(r.data.layout)), [[66.67, 33.33], [25, 75]]);
  assert.deepEqual(rows[1].elements[0].elements[0].data, { label: "Probe Sale", entity: "Probe Sale", aggregate: "count" });
});

test("migration: a tenant of the old version keeps its dashboards, pages and grants", () => t.run(async () => {
  const q = () => loopar.db.qx();
  await q().schema.createTable("Dashboard Item", (b) => {
    b.increments("id"); b.string("name"); b.integer("parent_id"); b.string("parent_document");
    for (const c of ["item_type", "label", "chart", "width", "entity", "aggregate", "value_field", "filter", "format", "prefix"]) b.string(c);
  });
  await q().schema.createTable("Desk Page Builder", (b) => { b.increments("id"); b.string("name"); b.string("module"); b.text("doc_structure"); b.integer("is_home"); b.string("gone"); });
  await q().schema.alterTable("Dashboard", (b) => { b.string("app"); b.text("items"); });
  await q()("Dashboard").insert({ id: 900, name: "Old Board", module: "", app: t.app, __document_status__: 1 });
  const { id } = await q()("Dashboard").where({ name: "Old Board" }).first("id");
  await q()("Dashboard Item").insert({ name: "i1", parent_id: id, parent_document: "Dashboard", item_type: "number", entity: "Probe Sale", aggregate: "count", width: "6" });
  await q()("Desk Page Builder").insert([{ name: "Desk Home", module: "core" }, { name: "Probe Old Page", module: t.app, doc_structure: "[]", is_home: 1, gone: "x" }]);
  await q()("Permission").insert({ name: "Role-Probe-Desk Page Builder-view", document: "Desk Page Builder", relation: "Role", relation_name: "Probe", action: "view", __document_status__: 1 });

  const migrate = { hasColumn: async (table, column) => (await loopar.db.getTableDescription(table)).some((c) => c.name === column) };
  for (let i = 0; i < 2; i++) await up({ knex: q(), db: loopar.db, log: () => {}, migrate } as any); // twice: nothing left to do

  const board = await q()("Dashboard").where({ name: "Old Board" }).first();
  assert.equal(board.module, t.app);
  assert.equal("app" in board || "items" in board, false);
  const [card] = JSON.parse(board.doc_structure)[0].elements[0].elements;
  assert.deepEqual([card.element, card.data.entity], ["number_card", "Probe Sale"]);
  assert.equal(((await view(DashboardController, "Dashboard", "Old Board", { query: { element: card.node } })) as any).value, 3);

  assert.equal(await q().schema.hasTable("Dashboard Item"), false);
  assert.equal(await q().schema.hasTable("Desk Page Builder"), false);
  assert.equal((await q()("Dashboard Builder").where({ name: "Probe Old Page" }).first()).is_home, 1);
  assert.equal((await q()("Permission").where({ name: "Role-Probe-Dashboard Builder-view" }).first()).document, "Dashboard Builder");
}));
