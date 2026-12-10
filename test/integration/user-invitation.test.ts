import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loopar, requestContext } from "loopar";
import { bootTestTenant, ADMIN } from "loopar/testing";

/**
 * A user created without a password is an invitation: status "Invited", no
 * sign-in until its owner chooses the password through the link (the reset
 * slot, 72 h). Setting it activates the account; the link works once.
 */
let t, recovery;
before(async () => {
  // The password rules, as on a production server (a development core takes any password).
  process.env.LOOPAR_PASSWORD_RULES = "1";
  t = await bootTestTenant();
  recovery = await import(path.join(process.cwd(), "apps/loopar/modules/auth/controllers/auth/recovery.ts"));
});
after(async () => {
  delete process.env.LOOPAR_PASSWORD_RULES;
  await t?.teardown();
});

const asAdmin = (fn?) => t.run(() => requestContext.run(
  { ...requestContext.getStore(), req: ({ __authUserName__: "Administrator", headers: { host: "test.localhost" }, cookies: {} } as any) }, fn));

const credentials = (user_name?, password?) => asAdmin(async () => {
  const form = await loopar.newDocument("Login", { user_name, password });
  return form.verifyCredentials().then(() => true, () => false);
});

const tokenOf = (url?) => new URL(url).searchParams.get("token");
const STRONG = "Choose-Another-Pass-123!";

test("a user saved without a password is invited and can't sign in", async () => {
  await asAdmin(async () => {
    const user = await loopar.newDocument("User", { name: "invited.one", email: "invited.one@loopar.test", user_type: "System" });
    await user.save();
    const row = await loopar.db.qx()("User").where({ name: "invited.one" }).first("account_status", "password");
    assert.equal(row.account_status, "Invited");
    assert.ok(!row.password, "no password stored");
  });
  assert.equal(await credentials("invited.one", ""), false);
  assert.equal(await credentials("invited.one", "anything"), false);
});

test("the invitation link sets the password once and activates the account", async () => {
  const url = await asAdmin(async () => (await loopar.getDocument("User", "invited.one")).invitationLink());
  const token = tokenOf(url);

  await asAdmin(async () => {
    const check = await recovery.validatePasswordResetToken(token);
    assert.equal(check.valid, true);
    assert.equal(check.purpose, "invitation");

    await assert.rejects(() => recovery.resetPassword(token, STRONG, "different"), /do not match/);
    await assert.rejects(() => recovery.resetPassword(token, "short", "short"));
    await recovery.resetPassword(token, STRONG, STRONG);

    const row = await loopar.db.qx()("User").where({ name: "invited.one" }).first("account_status");
    assert.equal(row.account_status, "Active");
    assert.equal((await recovery.validatePasswordResetToken(token)).valid, false, "the link works once");
  });
  assert.equal(await credentials("invited.one", STRONG), true);

  await asAdmin(async () => {
    await assert.rejects(() => loopar.getDocument("User", "invited.one").then((u) => u.invitationLink()), /already has a password/);
  });
});

test("a newer invitation link replaces the previous one", async () => {
  await asAdmin(async () => {
    const user = await loopar.newDocument("User", { name: "invited.two", email: "invited.two@loopar.test", user_type: "System" });
    await user.save();
    const doc = await loopar.getDocument("User", "invited.two");
    const first = tokenOf(await doc.invitationLink());
    const second = tokenOf(await doc.invitationLink());
    assert.equal((await recovery.validatePasswordResetToken(first)).valid, false);
    assert.equal((await recovery.validatePasswordResetToken(second)).valid, true);
  });
});

test("a user saved with a password is active right away", async () => {
  await asAdmin(async () => {
    const user = await loopar.newDocument("User", {
      name: "direct.user", email: "direct.user@loopar.test", user_type: "System",
      password: ADMIN.password, confirm_password: ADMIN.password,
    });
    await user.save();
    const row = await loopar.db.qx()("User").where({ name: "direct.user" }).first("account_status");
    assert.equal(row.account_status, "Active");
  });
  assert.equal(await credentials("direct.user", ADMIN.password), true);
});

test("saving an invited user's form keeps it invited (the masked password is not a new one)", async () => {
  await asAdmin(async () => {
    const user = await loopar.newDocument("User", { name: "invited.three", email: "invited.three@loopar.test", user_type: "System" });
    await user.save();
    const doc = await loopar.getDocument("User", "invited.three");
    doc.first_name = "Third";
    doc.password = doc.protectedPassword;
    doc.confirm_password = doc.protectedPassword;
    await doc.save();
    const row = await loopar.db.qx()("User").where({ name: "invited.three" }).first("account_status", "password");
    assert.equal(row.account_status, "Invited");
    assert.ok(!row.password, "still no password");
  });
});

test("correcting an invited user's email revokes the link sent to the wrong address", async () => {
  const emailChange = await import(path.join(process.cwd(), "apps/loopar/modules/auth/controllers/auth/email-change.ts"));
  await asAdmin(async () => {
    const user = await loopar.newDocument("User", { name: "typo.user", email: "typo.usr@loopar.test", user_type: "System" });
    await user.save();
    const wrongLink = tokenOf(await (await loopar.getDocument("User", "typo.user")).invitationLink());

    await emailChange.adminSetEmail("typo.user", "typo.user@loopar.test");

    const row = await loopar.db.qx()("User").where({ name: "typo.user" }).first("email", "account_status");
    assert.equal(row.email, "typo.user@loopar.test");
    assert.equal(row.account_status, "Invited");
    assert.equal((await recovery.validatePasswordResetToken(wrongLink)).valid, false, "the old link is dead");
  });
});

test("an invited user's name can be corrected: roles, grants and history follow it", async () => {
  await asAdmin(async () => {
    const user = await loopar.newDocument("User", { name: "typo.usr", email: "typo.usr@loopar.test", user_type: "System" });
    await user.save();
    const { id } = await loopar.db.qx()("User").where({ name: "typo.usr" }).first("id");
    const role = (await loopar.db.qx()("Role").first("name")).name;
    await (await loopar.newDocument("User Role", { user: "typo.usr", role })).save();
    await loopar.db.insertRow("Permission", {
      name: loopar.getUniqueKey(), relation: "User", relation_name: "typo.usr", document: "Desk Home", action: "view", scope: "all",
    });
    const oldToken = tokenOf(await (await loopar.getDocument("User", "typo.usr")).invitationLink());

    const doc = await loopar.getDocument("User", "typo.usr");
    await assert.rejects(() => doc.rename("Administrator"), /invalid/);
    await assert.rejects(() => doc.rename("x"), /valid email|3 characters/);
    const renamed = await doc.rename("fixed.user");
    assert.equal(renamed.to, "fixed.user");

    const row = await loopar.db.qx()("User").where({ name: "fixed.user" }).first("id", "account_status");
    assert.equal(row.id, id, "same record");
    assert.equal(row.account_status, "Invited");
    assert.ok(!(await loopar.db.qx()("User").where({ name: "typo.usr" }).first("id")));
    assert.equal((await loopar.db.qx()("User Role").where({ user: "fixed.user" })).length, 1);
    assert.equal((await loopar.db.qx()("User Role").where({ user: "typo.usr" })).length, 0);
    assert.equal((await loopar.db.qx()("Permission").where({ relation: "User", relation_name: "fixed.user" })).length, 1);
    assert.equal((await loopar.db.qx()("Document History").where({ document: "User", document_name: "typo.usr" })).length, 0);
    const logged = await loopar.db.qx()("Document History").where({ document: "User", document_name: "fixed.user", action: "Updated" });
    assert.ok(logged.some((h) => JSON.parse(h.diff || "{}").name?.before === "typo.usr"), "the rename is in the history");

    assert.equal((await recovery.validatePasswordResetToken(oldToken)).valid, false, "the old link stops working");
    const fresh = tokenOf(await (await loopar.getDocument("User", "fixed.user")).invitationLink());
    assert.equal((await recovery.validatePasswordResetToken(fresh)).valid, true);
  });
});

test("an active user's name can't change", async () => {
  await asAdmin(async () => {
    const doc = await loopar.getDocument("User", "invited.one");
    await assert.rejects(() => doc.rename("invited.uno"), /can't change/);
  });
});

test("an invited user is deleted freely; an active one with activity is not", async () => {
  await asAdmin(async () => {
    const invited = await loopar.newDocument("User", { name: "gone.soon", email: "gone.soon@loopar.test", user_type: "System" });
    await invited.save();
    await (await loopar.getDocument("User", "gone.soon")).delete();
    assert.ok(!(await loopar.db.qx()("User").where({ name: "gone.soon" }).whereNull("__deleted_at__").first("id")));

    const active = await loopar.newDocument("User", {
      name: "worked.here", email: "worked.here@loopar.test", user_type: "System", password: STRONG, confirm_password: STRONG,
    });
    await active.save();
    await loopar.db.insertRow("Document History", {
      name: loopar.getUniqueKey(), document: "Desk Home", document_name: "x", action: "Updated", user: "worked.here",
      event_at: "2026-12-01 10:00:00",
    });
    await assert.rejects(() => loopar.getDocument("User", "worked.here").then((u) => u.delete()), /disable the account/);

    const idle = await loopar.newDocument("User", {
      name: "never.used", email: "never.used@loopar.test", user_type: "System", password: STRONG, confirm_password: STRONG,
    });
    await idle.save();
    await (await loopar.getDocument("User", "never.used")).delete();
  });
});
