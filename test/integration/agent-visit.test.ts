/** The session of a few minutes with which Loopar Studio looks at the desk: it is of who it says, it ends, and it is never renewed. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { bootTestTenant } from "loopar/testing";
import { requestContext, getTenant } from "../../packages/loopar/core/server/router/request-context.ts";

let t: Awaited<ReturnType<typeof bootTestTenant>>;
before(async () => { t = await bootTestTenant({}); });
after(async () => { await t?.teardown(); });

test("a pass opens the desk while it lasts, and isn't made longer", () => t.run(async () => {
  const { loopar } = await import("loopar");
  const { cookies, until } = loopar.auth.pass("Administrator");
  assert.ok(until > Date.now() + 4 * 60_000 && until <= Date.now() + 5 * 60_000);
  const set: string[] = [], tenant = getTenant();
  const visit = <T>(fn: () => T) => requestContext.run({ tenant, req: { cookies, headers: {} }, res: { cookie: (n: string) => { set.push(n); }, clearCookie: (n: string) => { set.push(`-${n}`); } } } as any, fn);
  assert.equal(visit(() => loopar.auth.user()), "Administrator");
  assert.equal((await visit(() => loopar.auth.award()))?.name, "Administrator");
  assert.ok(!set.includes(loopar.auth.tokenName), "with less than what a session is renewed at, it stays as it is");

  const now = Date.now;
  Date.now = () => until + 1000;
  try {
    assert.equal(visit(() => loopar.auth.user()), null);
    assert.equal(await visit(() => loopar.auth.award()), null);
  } finally { Date.now = now; }
}));
