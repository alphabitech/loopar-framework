/** A session ends when it says, and can be closed from another device: its cookie alone opens nothing. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { loopar, deviceOf } from "loopar";
import { bootTestTenant } from "loopar/testing";
import { requestContext, getTenant } from "../../packages/loopar/core/server/router/request-context.ts";

const ADMIN = "Administrator";
let t: Awaited<ReturnType<typeof bootTestTenant>>;
before(async () => { t = await bootTestTenant(); });
after(async () => { await t?.teardown(); });

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
/** A browser: what it is told to keep, it keeps. */
function browser(agent: string) {
  const cookies: Record<string, string> = {}, tenant = getTenant();
  const visit = <T>(fn: () => T): T => requestContext.run({ tenant, req: { cookies: { ...cookies }, ip: "10.0.0.7", headers: { "user-agent": agent } }, res: { cookie: (n: string, v: string) => { cookies[n] = v; }, clearCookie: (n: string) => { delete cookies[n]; } } } as any, fn);
  return { cookies, visit, who: () => visit(() => loopar.auth.user()), award: () => visit(() => loopar.auth.award()) };
}
const signIn = (b: ReturnType<typeof browser>, more = {}) => b.visit(() => loopar.auth.login({ name: ADMIN, email: "a@a.test", user_type: "System" }, more));
const later = async (ms: number, fn: () => unknown) => { const now = Date.now; const at = now() + ms; Date.now = () => at; try { await fn(); } finally { Date.now = now; } };
const HOUR = 3600_000;

test("it is kept while it is used, and is over once it isn't; nothing brings it back", () => t.run(async () => {
  const b = browser(CHROME);
  signIn(b);
  const first = b.cookies[loopar.auth.tokenName];
  assert.equal((await b.award())?.name, ADMIN);
  assert.equal(b.cookies[loopar.auth.tokenName], first, "not made again in each request");
  // jsonwebtoken goes by Date.now too.
  await later(20 * HOUR, async () => { assert.equal((await b.award())?.name, ADMIN); });
  assert.notEqual(b.cookies[loopar.auth.tokenName], first);
  await later(40 * HOUR, () => { assert.equal(b.who(), ADMIN, "a day from its last use"); });
  const stolen = { ...b.cookies };
  await later(45 * HOUR, async () => {
    assert.equal(b.who(), null);
    assert.equal(await b.award(), null);
    Object.assign(b.cookies, stolen);
    assert.equal(await b.award(), null);
    assert.equal(b.visit(() => loopar.auth.signedIn(ADMIN)).length, 0);
  });
}));

test("signed in on another device, it is told and closed from here; the one of here stays", () => t.run(async () => {
  const office = browser(CHROME), phone = browser(IPHONE);
  signIn(office, { remember: true });
  assert.equal(office.cookies.signed_in_elsewhere, undefined);
  signIn(phone);
  assert.equal(phone.cookies.signed_in_elsewhere, "1");
  // Again in the same browser: it is the same place.
  signIn(phone);
  const list = phone.visit(() => loopar.auth.signedIn());
  assert.deepEqual(list.map((s) => [deviceOf(s.agent).browser, deviceOf(s.agent).system, s.mine, s.ip]).sort(), [["Chrome", "Windows", false, "10.0.0.7"], ["Safari", "iPhone", true, "10.0.0.7"]]);

  assert.equal(phone.visit(() => loopar.auth.closeSignedIn(ADMIN)), 1);
  assert.deepEqual([office.who(), phone.who()], [null, ADMIN]);
  assert.equal(await office.award(), null);
  phone.visit(() => { void loopar.auth.logout(); });
  assert.equal(phone.visit(() => loopar.auth.signedIn(ADMIN)).length, 0);
}));

test("a cookie of before, without its session, or of another one, opens nothing", () => t.run(async () => {
  const b = browser(CHROME);
  for (const more of [{}, { sid: "../../../etc/passwd" }, { sid: "a".repeat(24) }]) {
    b.cookies[loopar.auth.tokenName] = jwt.sign({ name: ADMIN, tenant: loopar.auth.tenantId, csrfToken: "x", ...more }, loopar.jwtSecret, { expiresIn: "1d" });
    assert.equal(b.who(), null);
  }
}));

test("another password, or disabling the account, signs it out of the other places", () => t.run(async () => {
  const user = await loopar.newDocument("User", { name: "ana.probe", email: "ana@a.test", first_name: "Ana", last_name: "Probe", user_type: "System", password: "Str0ng!pass-1", confirm_password: "Str0ng!pass-1" }) as any;
  await user.save();
  const b = browser(CHROME), enter = () => b.visit(() => loopar.auth.login({ name: "ana.probe", email: "ana@a.test", user_type: "System" }));
  const change = async (more: Record<string, unknown>) => { const doc = await loopar.getDocument("User", "ana.probe") as any; doc.password = doc.confirm_password = doc.protectedPassword; Object.assign(doc, more); await doc.save(); };
  enter();
  await change({ first_name: "Anita" });
  assert.equal(b.who(), "ana.probe", "nothing to do with it");
  await (await loopar.getDocument("User", "ana.probe") as any).changeProtectedField("password", "Str0ng!pass-2", { confirm: "Str0ng!pass-2" });
  assert.equal(b.who(), null);
  enter();
  await change({ disabled: 1 });
  assert.equal(b.who(), null);
}));
