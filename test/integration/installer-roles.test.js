import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loopar } from "loopar";
import { bootTestTenant, testAppName } from "loopar/testing.js";

/*
 * An app's declared role replaces the convention's role of the same name in
 * any case ("PROBE Manager" vs the module's "Probe Manager"), and a duplicate
 * left by an older install is retired: its users move to the declared role,
 * its grants go. (erp's roles: apps/erp/test/installer-roles.test.js.)
 */

const app = testAppName();
const INSTALLER = `
import { CoreInstaller } from "loopar";

export default class installer extends CoreInstaller {
  static moduleRoles = { "${app}": { label: "Probe" } };
  static roles = [
    { name: "PROBE Manager", description: "Declared", is_system_role: 1, grants: [{ document: "Module:${app}", action: "*" }] },
  ];
}
`;

let t, Installer, label;
before(async () => {
  t = await bootTestTenant({ entities: { "Probe Item": { fields: [] } }, appFiles: { "installer.js": INSTALLER } });
  Installer = (await import(path.join(process.cwd(), "apps", app, "installer.js"))).default;
  label = loopar.utils.Capitalize(app.replace(/[-_]+/g, " "));
});
after(async () => { await t?.teardown(); });

const roles = () => loopar.db.getAll("Role", ["name"], { app }).then((r) => r.map((x) => x.name).sort());
const expected = () => ["PROBE Manager", "Probe User", `${label} Manager`, `${label} User`].sort();

test("no role differs from a declared one only in case", async () => {
  await t.run(async () => {
    assert.deepEqual(await roles(), expected());
    assert.equal(await loopar.db.getValue("Role", "description", "PROBE Manager"), "Declared");
  });
});

test("an older install's duplicate is retired; its users keep their access under the declared role", async () => {
  await t.run(async () => {
    await loopar.db.insertRow("Role", { name: "Probe Manager", app, is_system_role: 1, disabled: 0, description: "old" });
    await loopar.db.insertRow("Permission", { name: `Role-Probe Manager-Module:${app}-*`, relation: "Role", relation_name: "Probe Manager", document: `Module:${app}`, action: "*", app, deny: 0, scope: "all" });
    await loopar.db.insertRow("User Role", { name: "ur-dup-1", user: "Administrator", role: "Probe Manager" });

    await new Installer({ app_name: app }).seedRoles();

    assert.deepEqual(await roles(), expected());
    assert.equal((await loopar.db.getAll("Permission", ["name"], { relation: "Role", relation_name: "Probe Manager" })).length, 0, "no grant left on it");
    assert.equal((await loopar.db.getAll("User Role", ["role"], { user: "Administrator", role: "PROBE Manager" })).length, 1);
  });
});
