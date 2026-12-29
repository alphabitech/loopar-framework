import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loopar, fileManage, CoreInstaller } from "loopar";
import { bootTestTenant, writeTestApp } from "loopar/testing";

/*
 * An app's menu may open a page of an app it doesn't require: the route
 * answers only where that app is installed. The installer the app writes must
 * not list that page, or the app couldn't be installed anywhere else
 * (MISSING_DEPENDENCY). A page of an app it does require is still listed.
 */

// Test artifacts carry the pid last, so an interrupted run's are swept (core/testing/leftovers.ts).
const OTHER = `loopar-test-other-${process.pid}`;
const PAGE = "Probe Optional Page";
const KEY = `Page Builder:${PAGE}`;
const otherDir = path.join(process.cwd(), "apps", OTHER);

let t;
before(async () => {
  t = await bootTestTenant({ entities: { "Probe Item": { fields: [] } } });

  writeTestApp(process.cwd(), OTHER, { "Probe Other": { fields: [] } });
  const folder = `modules/${OTHER}/pages/probe-optional-page`;
  fs.mkdirSync(path.join(otherDir, folder), { recursive: true });
  fs.writeFileSync(path.join(otherDir, folder, "probe-optional-page.def.ts"),
    `export default defineEntity(${JSON.stringify({ name: PAGE, module: OTHER, doc_structure: [], __ENTITY__: "Page Builder" })});\n`);
  const file = path.join(otherDir, "installer.json");
  const installer = JSON.parse(fs.readFileSync(file, "utf8"));
  installer.documents["Builder:Page Builder"] = { __app__: "loopar" };
  installer.documents[KEY] = { __root__: `/apps/${OTHER}/${folder}` };
  fs.writeFileSync(file, JSON.stringify(installer, null, 2));

  await t.run(() => new CoreInstaller({ app_name: OTHER } as any).install());
});
after(async () => {
  await t?.teardown();
  fs.rmSync(otherDir, { recursive: true, force: true });
});

/** The installer of the test app, its menu opening the other app's page. */
const build = (requires: string) => t.run(async () => {
  const app = await loopar.getDocument("App", t.app);
  app.requires = requires;
  app.menu_items = [{ name: "probe-optional", page: PAGE, link: "Probe" }];
  await app.save({ validate: false });
  await (await loopar.getDocument("App", t.app)).buildInstaller();
  return fileManage.getConfigFile("installer", loopar.makePath("apps", t.app));
});

test("a menu page of an app that isn't required stays out of the documents, and in the menu", async () => {
  const { documents } = await build("");
  assert.deepEqual(documents[`App:${t.app}`].menu_items.map((i) => i.page), [PAGE]);
  assert.equal(KEY in documents, false);
});

test("a page of a required app is listed as a dependency", async () => {
  const { documents } = await build(OTHER);
  assert.deepEqual(documents[KEY], { __app__: OTHER });
});
