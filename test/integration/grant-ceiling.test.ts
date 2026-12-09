import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar, PermissionManager, requestContext, withSystemGrants } from "loopar";
import { bootTestTenant } from "loopar/testing";

/**
 * Grant ceiling (core/auth/grant-guard.ts): nobody gives more than they
 * hold, nothing on themselves, nothing on someone above them. Enforced on
 * the ORM writes of Permission / User Role / Role Include, so direct
 * insertRow/deleteWhere calls are checked like model saves.
 *
 * Cast: `gc.manager` holds User Manager + "GC Letters" (Letterhead:*) and
 * created `gc.peer`. "GC Companies" (Company:*) is beyond the manager;
 * `gc.other` is below it but created by someone else.
 */
let t, seq = 0;
before(async () => {
  t = await bootTestTenant();
  await t.run(async () => {
    await role("GC Letters", [["Letterhead", "*"]]);
    await role("GC Companies", [["Company", "*"]]);
    await user("gc.manager", "User Manager", "GC Letters");
    await user("gc.boss", "User Manager", "GC Letters", "GC Companies");
    await user("gc.other", "Desk User");
  });
  // Created by the manager: an account it manages (User Manager is 'own' on User).
  await as("gc.manager", async () => {
    await loopar.db.insertRow("User", { name: "gc.peer", email: "gc.peer@loopar.test", account_status: "Active" });
    await giveRole("gc.peer", "Desk User");
  });
});
after(async () => { await t?.teardown(); });

async function role(name?, grants = []) {
  if (!(await loopar.db.qx()("Role").where({ name }).first("id"))) {
    await (await loopar.newDocument("Role", { name, app: "loopar", is_system_role: 0 })).save();
  }
  for (const [document, action] of grants) {
    await loopar.db.insertRow("Permission", { name: `gc-${++seq}`, relation: "Role", relation_name: name, document, action, scope: "all", deny: 0 });
  }
  await PermissionManager.reloadRole(name);
}

async function user(name?, ...roles) {
  await loopar.db.insertRow("User", { name, email: `${name}@loopar.test`, account_status: "Active" });
  for (const r of roles) await loopar.db.insertRow("User Role", { name: `gc-${++seq}`, user: name, role: r });
  await PermissionManager.reload(name);
}

/** Runs `fn` signed in as `name`. */
const as = (name?, fn?) => t.run(() => requestContext.run(
  { ...requestContext.getStore(), req: ({ __authUserName__: name, headers: { host: "test.localhost" }, cookies: {} } as any) }, fn));

const giveRole = (u?, r?) => loopar.db.insertRow("User Role", { name: `gc-${++seq}`, user: u, role: r });
const grantUser = (u?, document?, action?, extra: Record<string, any> = {}) =>
  loopar.db.insertRow("Permission", { name: `gc-${++seq}`, relation: "User", relation_name: u, document, action, scope: "all", deny: 0, ...extra });

test("covers: concrete keys through roles and wildcards; a wildcard only by an equal or wider one", async () => {
  await t.run(async () => {
    assert.equal(PermissionManager.covers("gc.manager", "Letterhead", "list"), true);
    assert.equal(PermissionManager.covers("gc.manager", "Letterhead", "*"), true);
    assert.equal(PermissionManager.covers("gc.manager", "Company", "list"), false);
    assert.equal(PermissionManager.covers("gc.manager", "App:loopar", "list"), false, "holding one document isn't the whole app");
    assert.equal(PermissionManager.covers("gc.manager", "*", "*"), false);
    assert.equal(PermissionManager.covers("gc.boss", "Company", "list"), true);
  });
});

test("a user manager creates a user and gives only roles and grants it holds", async () => {
  await as("gc.manager", async () => {
    await (await loopar.newDocument("User", { name: "gc.new", email: "gc.new@loopar.test", user_type: "System" })).save();

    await giveRole("gc.new", "Desk User");
    await giveRole("gc.new", "GC Letters");
    await assert.rejects(() => giveRole("gc.new", "GC Companies"), /role GC Companies: it gives permissions beyond yours/);
    await assert.rejects(() => giveRole("gc.new", "System Manager"), /beyond yours/);

    await grantUser("gc.new", "Letterhead", "list");
    await assert.rejects(() => grantUser("gc.new", "Company", "list"), /You can't grant Company: list/);
    await assert.rejects(() => grantUser("gc.new", "*", "*"), /You can't grant \*: \*/);
  });
  await t.run(async () => {
    const roles = (await loopar.db.getAll("User Role", ["role"], { user: "gc.new" })).map((r) => r.role).sort();
    assert.deepEqual(roles, ["Desk User", "GC Letters"]);
  });
});

test("nothing on yourself: own roles and grants are someone else's call", async () => {
  await as("gc.manager", async () => {
    await assert.rejects(() => giveRole("gc.manager", "Desk User"), /your own roles/);
    await assert.rejects(() => grantUser("gc.manager", "Letterhead", "list"), /your own permissions/);
    const own = (await loopar.db.getAll("User Role", ["name"], { user: "gc.manager", role: "GC Letters" }))[0];
    await assert.rejects(() => loopar.db.deleteRow("User Role", own.name), /your own roles/);
  });
});

test("nothing on someone above you: their account, roles and grants are out of reach", async () => {
  await as("gc.manager", async () => {
    await assert.rejects(() => giveRole("gc.boss", "Desk User"), /You can't change gc.boss/);
    await assert.rejects(() => loopar.db.deleteWhere("User Role", { user: "gc.boss", role: "GC Letters" }), /You can't change gc.boss/);
    await assert.rejects(async () => {
      const boss = await loopar.getDocument("User", "gc.boss");
      boss.first_name = "Taken";
      await boss.save();
    }, /You can't change gc.boss/);
    await assert.rejects(() => loopar.getDocument("User", "gc.boss").then((u) => u.delete()), /You can't change gc.boss/);
    await assert.rejects(() => loopar.getDocument("User", "Administrator").then((u) => u.delete()), /Administrator/);

    // A peer with less is within reach.
    await giveRole("gc.peer", "GC Letters");
  });
});

test("lifting a deny gives; adding one only takes away", async () => {
  await as("gc.manager", async () => {
    await grantUser("gc.peer", "Letterhead", "delete", { deny: 1 });
    await loopar.db.deleteWhere("Permission", { relation: "User", relation_name: "gc.peer", document: "Letterhead", action: "delete", deny: 1 });
  });
  await t.run(() => grantUser("gc.peer", "Company", "delete", { deny: 1 }));
  await as("gc.manager", async () => {
    await assert.rejects(
      () => loopar.db.deleteWhere("Permission", { relation: "User", relation_name: "gc.peer", document: "Company", action: "delete", deny: 1 }),
      /You can't grant Company: delete/);
  });
});

test("a role beyond the editor can't be changed; one within reach can", async () => {
  await as("gc.manager", async () => {
    await assert.rejects(async () => {
      const r = await loopar.getDocument("Role", "GC Companies");
      r.description = "edited";
      await r.save();
    }, /role GC Companies: it gives permissions beyond yours/);
    await assert.rejects(
      () => loopar.db.insertRow("Permission", { name: `gc-${++seq}`, relation: "Role", relation_name: "GC Letters", document: "Company", action: "list", scope: "all", deny: 0 }),
      /You can't grant Company: list/);
  });
});

test("with User narrowed to 'own', only the accounts you created", async () => {
  await t.run(async () => {
    assert.equal(await loopar.db.qx()("User").where({ name: "gc.peer" }).first("__created_by__").then((r) => r.__created_by__), "gc.manager");
  });
  await as("gc.manager", async () => {
    await assert.rejects(() => giveRole("gc.other", "GC Letters"), /only manage the accounts you created/);
    await assert.rejects(async () => {
      const other = await loopar.getDocument("User", "gc.other");
      other.first_name = "Renamed";
      await other.save();
    }, /only manage the accounts you created/);
  });
});

test("withSystemGrants: a role the app decides to give isn't checked against the signed-in user", async () => {
  await as("gc.manager", async () => {
    await withSystemGrants(() => giveRole("gc.new", "GC Companies"));
  });
});
