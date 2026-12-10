import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// tenant-builder resolves sites/ from the working directory at import time.
const root = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-mail-"));
process.chdir(root);
const { tenant, normalizeMail } = await import("../../packages/loopar/bin/tenant/tenant-builder.ts");
const { deriveSecretKey, decryptSecret } = await import("../../packages/loopar/core/global/secrets.ts");
const { EmailService } = await import("../../packages/loopar/core/email.ts");

const sender = (user?, extra: Record<string, any> = {}) => ({ user, password: "enc:v1:x", replyTo: `info@${user.split("@")[1]}`, connectedAt: "2026-11-30 00:00:00", ...extra });

test("mail block: only usable senders are kept, addresses lowercased", () => {
  const m = normalizeMail({ notifyTo: " Me@Mail.com ", senders: { "A.com": { user: "NoReply@a.com", password: "p" }, "b.com": { user: "x@b.com" } } });
  assert.equal(m.notifyTo, "me@mail.com");
  assert.deepEqual(Object.keys(m.senders), ["a.com"]);
  assert.equal(m.senders["a.com"].user, "noreply@a.com");
});

test("saveTenant: notification and senders merge; null removes a sender; other config is kept", async () => {
  await tenant.saveTenant({ name: "acme", domain: "acme.com", status: "active" });
  await tenant.saveTenant({ name: "acme", mail: { senders: { "acme.com": sender("noreply@acme.com") } } });
  await tenant.saveTenant({ name: "acme", notification_email: "me@test.com" });
  await tenant.saveTenant({ name: "acme", mail: { senders: { "shop.com": sender("noreply@shop.com") } } });

  let t = tenant.readTenant("acme");
  assert.equal(t.domain, "acme.com");
  assert.equal(t.mail.notifyTo, "me@test.com");
  assert.deepEqual(Object.keys(t.mail.senders).sort(), ["acme.com", "shop.com"]);

  await tenant.saveTenant({ name: "acme", mail: { senders: { "shop.com": null } } });
  await tenant.saveTenant({ name: "acme", notification_email: "" });
  t = tenant.readTenant("acme");
  assert.equal(t.mail.notifyTo, "");
  assert.deepEqual(Object.keys(t.mail.senders), ["acme.com"]);

  // A save that doesn't mention mail (e.g. a domain change) keeps it.
  await tenant.saveTenant({ name: "acme", status: "active" });
  assert.equal(tenant.readTenant("acme").mail.senders["acme.com"].user, "noreply@acme.com");

  // Nothing left: the block disappears from config.json.
  await tenant.saveTenant({ name: "acme", mail: { senders: { "acme.com": null } } });
  const raw = JSON.parse(fs.readFileSync(path.join(root, "sites", "acme", "config.json"), "utf8"));
  assert.equal("mail" in raw, false);
});

test("encryptForTenant: readable with that tenant's key only", async () => {
  delete process.env.LOOPAR_SECRET_KEY;
  await tenant.saveTenant({ name: "one", status: "active" });
  await tenant.saveTenant({ name: "two", status: "active" });
  const enc = await tenant.encryptForTenant("one", "s3cret");
  const keyOne = deriveSecretKey(tenant.readTenant("one").secretKey);
  const keyTwo = deriveSecretKey(await tenant.ensureSecretKey("two"));
  assert.equal(decryptSecret(enc, keyOne), "s3cret");
  assert.throws(() => decryptSecret(enc, keyTwo));
});

/** An EmailService with its sources stubbed. */
function service({ record, own = {}, account = null, cp = { host: "smtp.migadu.com", port: 465, secure: 1 } }: Record<string, any>) {
  const s = new EmailService();
  s.tenantRecord = () => record;
  s.getSettings = async () => own;
  s.accountFor = async () => account;
  s.controlPlaneTransport = async () => cp;
  s.decrypt = () => "plain-pass";
  return s;
}

const record = (extra: Record<string, any> = {}): any => ({
  domain: "client.com",
  sites: { "shop.client.com": "shop" },
  mail: { notifyTo: "", senders: { "client.com": sender("noreply@client.com") } },
  ...extra,
});

test("resolve: no own server → control plane server + the domain's sender", async () => {
  const s = service({ record: record(), own: { from_name: "Client Inc" } });
  const r = await s.resolve(null);
  assert.equal(r.host, "smtp.migadu.com");
  assert.equal(r.user, "noreply@client.com");
  assert.equal(r.password, "plain-pass");
  assert.equal(r.from_email, "noreply@client.com");
  assert.equal(r.from_name, "Client Inc");
  assert.equal(r.reply_to, "info@client.com");
  assert.equal(r.notification_email, "info@client.com");
  assert.ok(r.inherited);
});

test("resolve: own Email Settings with a server wins over the inherited one", async () => {
  const own = { host: "mail.own.com", from_name: "X", from_email: "a@own.com" };
  const r = await service({ record: record(), own }).resolve(null);
  assert.equal(r, own);
});

test("resolve: a website without a sender of its own does not borrow the main domain's", async () => {
  const own = { from_name: "X" };
  const r = await service({ record: record(), own }).resolve("shop");
  assert.equal(r, own);
});

test("resolve: no control plane server → own settings (nothing to send through)", async () => {
  const own = { from_name: "X" };
  const r = await service({ record: record(), own, cp: null }).resolve(null);
  assert.equal(r, own);
});

test("notification email: the workspace record wins, else the domain's mailbox", async () => {
  assert.equal(await service({ record: record() , own: { from_name: "X" } }).notificationEmail(null), "info@client.com");
  const withNotify = record({ mail: { notifyTo: "me@test.com", senders: record().mail.senders } });
  assert.equal(await service({ record: withNotify, own: { from_name: "X" } }).notificationEmail(null), "me@test.com");
  // Even when the workspace has its own server.
  assert.equal(await service({ record: withNotify, own: { host: "h", notification_email: "n@own.com" } }).notificationEmail(null), "me@test.com");
});

test("rotated sender: the old pooled transporter is closed", async () => {
  const s = service({ record: record(), own: { from_name: "X" } });
  const first = await s.resolve(null);
  let closed = false;
  s.transporters.set(first.account, { close: () => { closed = true; } });
  s.tenantRecord = () => record({ mail: { senders: { "client.com": sender("noreply@client.com", { connectedAt: "2026-12-01 00:00:00" }) } } });
  const second = await s.resolve(null);
  assert.notEqual(second.account, first.account);
  assert.equal(closed, true);
  assert.equal(s.transporters.has(first.account), false);
});

test("Email Account without host borrows the control plane server when the workspace has none", async () => {
  const account = { name: "web@shop.client.com", user: "", password: "p", from_name: "Shop" };
  const r = await service({ record: record(), own: { from_name: "X" }, account }).resolve("shop");
  assert.equal(r.host, "smtp.migadu.com");
  assert.equal(r.user, "web@shop.client.com");
});

test("queue: the site is captured when queued and used when the queue sends it", async () => {
  const saved = [];
  const s = service({ record: record(), own: { from_name: "X" } });
  // Fake Email Queue documents: remember what was stored, hand it back to the processor.
  const doc = (v: Record<string, any> = {}) => Object.assign({ save: async function () { saved.push({ ...this }); } }, v);
  s.newQueueEntry = async () => doc() as any;
  {
    const q = await s.queue({ to: "a@b.com", subject: "Hi", html: "<p>x</p>", app: "shop" });
    assert.equal(q.success, true, q.error);
    assert.equal(saved.at(-1).web_app, "shop");

    let usedApp;
    s.send = async (opts) => { usedApp = opts.app; return { success: true, messageId: "m1" }; };
    await s.processQueueItem(doc({ ...saved.at(-1) }));
    assert.equal(usedApp, "shop");

    await s.processQueueItem(doc({ ...saved.at(-1), web_app: "" }));
    assert.equal(usedApp, null);
  }
});

test("two control planes: the sender's own control plane is the server", async () => {
  const s = new EmailService();
  s.tenantRecord = () => record({ mail: { senders: { "client.com": sender("noreply@client.com", { source: "cloud" }) } } });
  s.getSettings = async () => ({ from_name: "X" });
  s.accountFor = async () => null;
  s.decrypt = () => "p";
  const asked = [];
  s.controlPlaneTransport = async (source) => { asked.push(source); return { host: source === "cloud" ? "smtp.migadu.com" : "smtp.gmail.com" }; };
  const r = await s.resolve(null);
  assert.deepEqual(asked, ["cloud"]);
  assert.equal(r.host, "smtp.migadu.com");
});

test("mail block keeps the sender's control plane", () => {
  const m = normalizeMail({ senders: { "a.com": { user: "n@a.com", password: "p", source: "cloud" } } });
  assert.equal(m.senders["a.com"].source, "cloud");
});

test("inherited notification: record, then own Email Settings, then the domain's mailbox", async () => {
  const own = { from_name: "X", notification_email: "office@client.com" };
  assert.equal(await service({ record: record(), own }).notificationEmail(null), "office@client.com");
  assert.equal(await service({ record: record(), own: { from_name: "X" } }).notificationEmail(null), "info@client.com");
});
