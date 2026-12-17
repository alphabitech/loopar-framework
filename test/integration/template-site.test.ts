import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { readDefinition, writeDefinition } from "loopar/core/global/definition-file";
import {
  installSiteFromTemplate, readAppHeader, isTemplateHeader,
} from "../../packages/loopar/apps/core/modules/system/forms/installer/template.ts";

/**
 * Website templates: a site is a copy of a template app, owned by one tenant.
 * The template is written by the test and exists only for this run.
 */
// Test artifacts carry the pid last, so an interrupted run's are swept (core/testing/leftovers.ts).
const TEMPLATE = `loopar-test-tpl-${process.pid}`;
const SITE = `loopar-test-site-${process.pid}`;
const PAGE = "Probe Template Home";
const PAGE_FOLDER = "probe-template-home";

const root = process.cwd();
const templateDir = path.join(root, "apps", TEMPLATE);
const siteDir = path.join(root, "apps", SITE);

function writeTemplate() {
  fs.rmSync(templateDir, { recursive: true, force: true });
  const pageDir = path.join(templateDir, "modules", TEMPLATE, "pages", PAGE_FOLDER);
  fs.mkdirSync(pageDir, { recursive: true });

  writeDefinition(path.join(pageDir, PAGE_FOLDER), {
    name: PAGE,
    module: TEMPLATE,
    doc_structure: [],
    __ENTITY__: "Page Builder",
  });
  fs.writeFileSync(path.join(pageDir, `${PAGE_FOLDER}.ts`),
    "import { BaseDocument } from 'loopar';\n\nexport default class ProbeTemplateHome extends BaseDocument {}\n");
  fs.writeFileSync(path.join(pageDir, `${PAGE_FOLDER}-controller.ts`),
    "import { PageController } from 'loopar';\n\nexport default class ProbeTemplateHomeController extends PageController {}\n");

  fs.writeFileSync(path.join(templateDir, "installer.json"), JSON.stringify({
    App: { name: TEMPLATE, version: "0.0.1", is_template: 1 },
    documents: {
      "Entity:Module": { __app__: "loopar" },
      "Entity:App": { __app__: "loopar" },
      [`App:${TEMPLATE}`]: {
        name: TEMPLATE, version: "0.0.1", autor: "test@loopar.test", has_website: 1, is_template: 1,
        menu_items: [{
          name: "tpltest01menu", page: PAGE, link: "Home", parent_menu: null, router_only: 0,
          parent_document: "App", document_parent_name: null,
        }],
        menu_actions: [],
      },
      [`Module:${TEMPLATE}`]: { name: TEMPLATE, description: "Test template", app_name: TEMPLATE, icon: "LayoutTemplate", in_sidebar: 0 },
      "Entity:Menu Item": { __app__: "loopar" },
      "Entity:Menu Action": { __app__: "loopar" },
      "Entity:Entity": { __app__: "loopar" },
      "Builder:Page Builder": { __app__: "loopar" },
      [`Page Builder:${PAGE}`]: { __root__: `/apps/${TEMPLATE}/modules/${TEMPLATE}/pages/${PAGE_FOLDER}` },
    },
    // The App record again, once its pages exist: that is when its menu rows are saved.
    postInstaller: { [`App:${TEMPLATE}`]: "link" },
  }, null, 2) + "\n");
}

let t;
before(async () => {
  writeTemplate();
  t = await bootTestTenant();
});
after(async () => {
  await t?.teardown();
  fs.rmSync(siteDir, { recursive: true, force: true });
  fs.rmSync(templateDir, { recursive: true, force: true });
});

test("the template's header marks it as a template", () => {
  assert.ok(isTemplateHeader(readAppHeader(TEMPLATE)));
});

test("a site made from a template is the workspace's website, with the template's pages as its own", async () => {
  await t.run(async () => {
    await installSiteFromTemplate(TEMPLATE, SITE);

    assert.equal(loopar.webApp?.name, SITE);
    assert.deepEqual(loopar.webApp.menu_items.map((m) => [m.link, m.page]), [["Home", PAGE]]);
    assert.equal(loopar.getRef(PAGE)?.__APP__, SITE, "the page belongs to the site");

    // The copy's definitions name the site's module, not the template's.
    const page = readDefinition(path.join(siteDir, "modules", SITE, "pages", PAGE_FOLDER, PAGE_FOLDER));
    assert.equal(page?.module, SITE);

    // The copy is a regular app of this tenant, not a template any more.
    const header = readAppHeader(SITE);
    assert.equal(header.is_template, undefined);
    assert.equal(header.template, TEMPLATE);
    assert.equal(header.owner_tenant, loopar.tenantId);
  });

  // The template itself is untouched.
  const original = readDefinition(path.join(templateDir, "modules", TEMPLATE, "pages", PAGE_FOLDER, PAGE_FOLDER));
  assert.equal(original?.module, TEMPLATE);
  assert.ok(isTemplateHeader(readAppHeader(TEMPLATE)));
});
