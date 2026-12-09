import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar, PermissionManager } from "loopar";
import { bootTestTenant } from "loopar/testing";

/**
 * Roles that include roles (Role → Role Include rows): a role holds its own
 * grants plus those of every role it includes, transitively. Module grants
 * (`Module:<module>`) cover every document of the module. Roles are saved
 * through their model, so the hooks that refresh PermissionManager run.
 */
let t;
before(async () => { t = await bootTestTenant(); });
after(async () => { await t?.teardown(); });

let seq = 0;
const grant = (role?, document?, action?, { scope = "all" }: Record<string, any> = {}) =>
  loopar.db.insertRow("Permission", {
    name: `test-${role}-${document}-${action}-${++seq}`,
    relation: "Role", relation_name: role, document, action, scope, deny: 0, app: "loopar",
  });

const role = async (name?, { includes = [], disabled = 0 }: Record<string, any> = {}) => {
  const existing = await loopar.getDocument("Role", name, null, { ifNotFound: null });
  const doc = existing ?? await loopar.newDocument("Role", { name, app: "loopar", is_system_role: 0 });
  doc.disabled = disabled;
  doc.includes = includes.map((r) => ({ role: r }));
  await doc.save();
  return name;
};

const userWith = async (name?, ...roles) => {
  if (!(await loopar.db.qx()("User").where({ name }).first("id"))) {
    await loopar.db.insertRow("User", { name, email: `${name}@loopar.test` });
  }
  for (const r of roles) await loopar.db.insertRow("User Role", { name: `${name}-${r}-${++seq}`, user: name, role: r });
  await PermissionManager.reload(name);
  return name;
};

test("a role holds the grants of the roles it includes, transitively", async () => {
  await t.run(async () => {
    await role("Inc Base");
    await grant("Inc Base", "App", "view");
    await role("Inc Middle", { includes: ["Inc Base"] });
    await grant("Inc Middle", "Entity", "list");
    await role("Inc Top", { includes: ["Inc Middle"] });

    const u = await userWith("inc-top-user", "Inc Top");
    assert.equal(PermissionManager.scope("App", "view", u), "all", "two levels down");
    assert.equal(PermissionManager.scope("Entity", "list", u), "all", "one level down");
    assert.equal(PermissionManager.scope("App", "delete", u), null);
  });
});

test("a grant added to an included role reaches the holders of the including role", async () => {
  await t.run(async () => {
    await role("Late Base");
    await role("Late Top", { includes: ["Late Base"] });
    const u = await userWith("late-user", "Late Top");
    assert.equal(PermissionManager.can("Module", "view", u), false);

    // What the Permission hook does after the commit (not awaited by the save).
    await grant("Late Base", "Module", "view");
    await PermissionManager.reloadRole("Late Base");
    assert.equal(PermissionManager.can("Module", "view", u), true);
  });
});

test("removing an include, or disabling the included role, takes its grants away", async () => {
  await t.run(async () => {
    await role("Drop Base");
    await grant("Drop Base", "App", "update");
    await role("Drop Top", { includes: ["Drop Base"] });
    const u = await userWith("drop-user", "Drop Top");
    assert.equal(PermissionManager.can("App", "update", u), true);

    await role("Drop Base", { disabled: 1 });
    assert.equal(PermissionManager.can("App", "update", u), false, "disabled role grants nothing");

    await role("Drop Base", { disabled: 0 });
    assert.equal(PermissionManager.can("App", "update", u), true);

    await role("Drop Top", { includes: [] });
    assert.equal(PermissionManager.can("App", "update", u), false, "include removed");
  });
});

test("a role can't include itself, a role twice, or a role that includes it", async () => {
  await t.run(async () => {
    await role("Cycle A");
    await role("Cycle B", { includes: ["Cycle A"] });
    await assert.rejects(() => role("Cycle A", { includes: ["Cycle A"] }), /itself/);
    await assert.rejects(() => role("Cycle A", { includes: ["Cycle B"] }), /cycle/);
    await assert.rejects(() => role("Cycle C", { includes: ["Cycle A", "Cycle A"] }), /twice/);
  });
});

test("a Module:<module> grant covers every document of the module", async () => {
  await t.run(async () => {
    await role("Auth Readers");
    await grant("Auth Readers", "Module:auth", "list");
    const u = await userWith("auth-reader", "Auth Readers");
    const [module] = PermissionManager.modulesOf("Role");
    assert.equal(module, "auth");
    assert.equal(PermissionManager.can("Role", "list", u), true);
    assert.equal(PermissionManager.can("Permission", "list", u), true);
    assert.equal(PermissionManager.can("Role", "delete", u), false);
    assert.equal(PermissionManager.can("App", "list", u), false, "outside the module");
  });
});

test("whoever may see a document may search the documents it links to", async () => {
  await t.run(async () => {
    // User Role links User and Role.
    await role("Link Readers");
    await grant("Link Readers", "User Role", "view");
    const u = await userWith("link-reader", "Link Readers");
    assert.equal(PermissionManager.can("Role", "search", u), true, "linked → search");
    assert.equal(PermissionManager.can("User", "search", u), true, "linked → search");
    assert.equal(PermissionManager.can("Role", "view", u), false, "opening the linked record needs its own grant");

    await role("Link Portal");
    await grant("Link Portal", "User Role", "view", { scope: "portal" });
    const p = await userWith("link-portal", "Link Portal");
    assert.equal(PermissionManager.can("Role", "search", p), false, "not from portal grants");
  });
});
