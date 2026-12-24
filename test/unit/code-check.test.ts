/**
 * Do the installed apps work with the framework on disk?
 * (packages/loopar/bin/code-check.ts)
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkAppsCode } from "loopar/bin/code-check";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-code-check-"));
const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), content);
};
const definition = (name: string, kind: string) =>
  `export default defineEntity({\n  name: "${name}",\n  doc_structure: [],\n  __ENTITY__: "${kind}",\n});\n`;
after(() => fs.rmSync(root, { recursive: true, force: true }));

test("a missing export or document kind is a problem only in an app some site uses", async () => {
  // The framework: it has entities and pages, and no longer exports `OldPage`.
  write("packages/loopar/apps/core/modules/core/entity.def.ts", definition("Entity", "Entity"));
  write("packages/loopar/apps/core/modules/core/page-builder.def.ts", definition("Page Builder", "Entity"));
  write("framework.ts", "export class Page {}");

  for (const app of ["shop", "unused"]) {
    const pages = `apps/${app}/modules/m/pages/home`;
    write(`${pages}/home.def.ts`, definition(`${app} home`, "Old Page Builder"));
    write(`${pages}/home-controller.ts`, 'import { OldPage } from "../../../../../../framework.ts";\nexport default class Home extends OldPage {}');
    write(`${pages}/client/home-page.tsx`, 'import "not-for-the-server";');
    write(`apps/${app}/installer.ts`, "export default class Installer {}");
    write(`apps/${app}/script.ts`, 'throw new Error("a script is not a hook: never loaded");');
  }
  write("apps/fine/modules/m/entities/item/item.def.ts", definition("Item", "Entity"));
  write("apps/fine/modules/m/entities/item/item.ts", 'import { Page } from "../../../../../../framework.ts";\nexport default class Item extends Page {}');
  write("sites/one/config/installed-apps.json", '{ "loopar": {}, "shop": {}, "fine": {} }');

  const { problems, unused } = await checkAppsCode(root);
  assert.deepEqual(problems.map((p) => [p.app, path.basename(p.file)]).sort(), [["shop", "home-controller.ts"], ["shop", "home.def.ts"]]);
  assert.match(problems.find((p) => p.file.endsWith("controller.ts"))!.message, /OldPage/);
  assert.match(problems.find((p) => p.file.endsWith(".def.ts"))!.message, /Old Page Builder, which no longer exists/);
  assert.deepEqual([...new Set(unused.map((p) => p.app))], ["unused"]);
});
