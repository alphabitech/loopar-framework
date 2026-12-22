import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar, fileManage, requestContext } from "loopar";
import { bootTestTenant } from "loopar/testing";
import ModuleController from "../../apps/loopar/modules/core/entities/module/module-controller.ts";

/**
 * The module page lists every document of the module at once, in sections by
 * what they are for, whatever builder made them. Leftover rows (no definition
 * on disk) show nowhere and never get into the app's installer.
 */
let t;
before(async () => {
  t = await bootTestTenant({
    entities: {
      ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Probe Item ${i + 1}`, { fields: [] }])),
      "Probe Row": { is_child: 1, fields: [] },
      "Probe Options": { is_single: 1, fields: [{ name: "color" }] },
    },
  });
  await t.run(async () => {
    await loopar.db.qx()("Page Builder").insert({ name: "Probe Ghost", module: t.app, doc_structure: "[]", __document_status__: 1 });
    await loopar.db.qx()("Entity").insert({ name: "Probe Lost", module: t.app, doc_structure: "[]", __document_status__: 1 });
  });
});
after(async () => { await t?.teardown(); });

/** The page's rows and groups, as `user` gets them. */
async function modulePage(name, { user = "Administrator", query = {} }: Record<string, any> = {}) {
  const c: any = new ModuleController({ document: "Module", action: "view", name, method: "GET", data: {} } as any);
  let page;
  c.render = (list, extra) => (page = { ...list, ...extra });
  const auth: any = loopar.auth, own = Object.hasOwn(auth, "user"), previous = auth.user;
  auth.user = () => user;
  try {
    await requestContext.run({ tenant: { name: t.name }, req: ({ query, __CONTROLLER__: { document: "Module" } } as any) }, () => c.actionView());
  } finally {
    own ? (auth.user = previous) : delete auth.user;
  }
  return page;
}
const section = (page, value) => page.rows.filter((r) => r.__section__ === value).map((r) => r.name);

test("every document of the module, in one page, sorted into sections", () => t.run(async () => {
  const page = await modulePage(t.app);
  assert.equal(section(page, "records").length, 12, "past the 10 a list page holds");
  assert.deepEqual(section(page, "settings"), ["Probe Options"]);
  assert.deepEqual(section(page, "development"), ["Probe Row"]);
  assert.deepEqual(page.__GROUPS__.groups.map((g) => g.value), ["records", "settings", "development"]);
  assert.equal(page.__GROUPS__.groups.at(-1).collapsed, true);
  assert.equal(page.pagination.totalPages, 1);
}));

test("desk pages with desk data are dashboards; the generic app home is development", () => t.run(async () => {
  const page = await modulePage("core");
  assert.deepEqual(section(page, "dashboards"), ["Desk Home"]);
  assert.ok(section(page, "pages").includes("Translator"));
  assert.ok(section(page, "development").includes("App Home"));
}));

test("the search reaches every type and unfolds what it finds", () => t.run(async () => {
  const page = await modulePage(t.app, { query: { name: "row" } });
  assert.deepEqual(page.rows.map((r) => r.name), ["Probe Row"]);
  assert.ok(!page.__GROUPS__.groups[0].collapsed);
}));

test("development material is the Administrator's", () => t.run(async () => {
  const page = await modulePage(t.app, { user: "nobody@example.com" });
  assert.deepEqual(section(page, "development"), []);
}));

test("a row without a definition has no card and stays out of the installer", () => t.run(async () => {
  assert.equal((await modulePage(t.app)).rows.some((r) => ["Probe Ghost", "Probe Lost"].includes(r.name)), false);

  const app = await loopar.getDocument("App", t.app);
  await app.buildInstaller();
  const shipped = await fileManage.getConfigFile("installer", loopar.makePath("apps", t.app));
  const keys = [...Object.keys(shipped.documents), ...Object.keys(shipped.postInstaller)];
  assert.deepEqual(keys.filter((k) => /Ghost|Lost/.test(k)), []);
  assert.ok("Entity:Probe Item 1" in shipped.documents);
}));

test("each app ships its own charts", () => t.run(async () => {
  const chart = { entity: "User", chart_type: "bar", aggregate: "count", group_by: "field", x_field: "user_type" };
  await (await loopar.newDocument("Dashboard Chart", { ...chart, name: "Probe App Chart", app: t.app })).save();
  await (await loopar.newDocument("Dashboard Chart", { ...chart, name: "Probe Site Chart" })).save();

  const app = await loopar.getDocument("App", t.app);
  await app.buildInstaller();
  const { documents } = await fileManage.getConfigFile("installer", loopar.makePath("apps", t.app));
  assert.equal("Dashboard Chart:Probe App Chart" in documents, true);
  assert.equal("Dashboard Chart:Probe Site Chart" in documents, false);
}));
