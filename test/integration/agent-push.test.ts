/** The Loopar Builder pushes with the Git account Loopar has for each repository's owner, although no user is signed in. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { bootTestTenant } from "loopar/testing";

const APP = `loopar-test-push-${process.pid}`;
const DIR = path.join(process.cwd(), "apps", APP);
const REMOTE = fs.mkdtempSync(path.join(os.tmpdir(), "builder-push-"));
const git = (...args: string[]) => execFileSync("git", args, { cwd: DIR, encoding: "utf8" });
/** GitHub as the token's owner sees it: the login, and the organizations. */
const PEOPLE: Record<string, [string, string[]]> = { "token-first": ["first", []], "token-second": ["ana", ["Second-Org"]] };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any) => {
  if (!String(url).startsWith("https://api.github.com/")) return realFetch(url, init);
  const [login, orgs] = PEOPLE[/token-\w+/.exec(JSON.stringify([...new Headers(init?.headers)]))![0]];
  return Response.json(/orgs/.test(url) ? orgs.map((o) => ({ login: o })) : /emails/.test(url) ? [{ email: `${login}@example.com`, primary: true, verified: true }] : { id: 1, login, name: `Author ${login}` });
}) as typeof fetch;

let t: Awaited<ReturnType<typeof bootTestTenant>>;

before(async () => {
  t = await bootTestTenant({});
  fs.mkdirSync(DIR);
  fs.writeFileSync(path.join(DIR, "installer.json"), JSON.stringify({ App: { name: APP, version: "1.0.0" } }));
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "First");
  execFileSync("git", ["init", "-q", "--bare", REMOTE]);
  git("remote", "add", "origin", "https://github.com/second-org/thing.git");
  // Nothing leaves the machine: that address is this folder.
  git("config", `url.${REMOTE}.pushInsteadOf`, "https://github.com/second-org/thing.git");
});
after(async () => { globalThis.fetch = realFetch; await t?.teardown(); for (const d of [DIR, REMOTE]) fs.rmSync(d, { recursive: true, force: true }); });

test("the account is the one of the repository's owner, and none when nobody has it", () => t.run(async () => {
  const { loopar } = await import("loopar");
  const { serverAccount, pushApp } = await import("../../apps/loopar/modules/developer/entities/app-manager/git-actions.ts");
  const { resolveServerAccount } = await import("../../apps/loopar/modules/developer/entities/app-manager/git-accounts.ts");
  assert.equal(await serverAccount(APP), null);
  for (const token of ["token-first", "token-second"]) await (await loopar.newDocument("Git Account", { token })).save({});
  // Whoever added them (no user is signed in here either).
  for (const { name } of await loopar.db.getAll("Git Account", ["name"])) await loopar.db.setValue("Git Account", "__created_by__", "Administrator", name);
  const account = await serverAccount(APP);
  assert.deepEqual([account!.name, account!.token, account!.author.email], ["github:ana", "token-second", "ana@example.com"]);
  assert.equal((await resolveServerAccount("https://github.com/FIRST/x.git"))!.name, "github:first");
  assert.equal(await resolveServerAccount("https://github.com/stranger/x.git"), null, "never another owner's");

  // A file left out of the commit doesn't stop the push when it is asked so.
  fs.writeFileSync(path.join(DIR, "left.ts"), "");
  await assert.rejects(pushApp(APP, { account }), /Uncommitted/);
  await pushApp(APP, { account, dirty: true });
  assert.match(execFileSync("git", ["log", "--oneline", "main"], { cwd: REMOTE, encoding: "utf8" }), /First/);
}));
