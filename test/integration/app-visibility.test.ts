/**
 * A managed workspace is offered the server's public apps only: by what the
 * owner decided, else by whether the repository answers without credentials.
 */
import "loopar";
import { mock } from "bun:test";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { tenant, requestContext } from "loopar";
import { bootTestTenant, writeTestApp, type TestTenant } from "loopar/testing";
import { isSourceLockedAction } from "loopar/core/auth/source-lock";
import { getJob } from "loopar/core/jobs/jobs";
import { anonymousUrl, appVisibility, chooseVisibility, visibilityChoices, assertOffered } from "loopar/core/document/app-visibility";

const dir = path.join(process.cwd(), "apps/loopar/modules/developer/entities");
const { default: AppManager } = await import(path.join(dir, "app-manager/app-manager.ts"));
const { startTenantAppsJob, tenantApps } = await import(path.join(dir, "tenant-manager/tenant-apps.ts"));

// A folder name leftovers.ts sweeps if the run dies.
const app = `loopar-test-${process.pid}`;
const appDir = path.join(process.cwd(), "apps", app);
const realFetch = globalThis.fetch;
let host: () => Response = () => new Response("", { status: 401 });
const asked: { url: string; init: any }[] = [];

let t: TestTenant;
before(async () => {
  t = await bootTestTenant();
  writeTestApp(process.cwd(), app, { "Probe Item": { fields: [{ name: "price", format: "decimal" }] } });
  globalThis.fetch = (async (url: any, init: any) => {
    if (!String(url).includes("git.test")) return new Response("", { status: 401 });
    asked.push({ url: String(url), init });
    return host();
  }) as any;
});
after(async () => {
  globalThis.fetch = realFetch;
  chooseVisibility(app, null);
  fs.rmSync(appDir, { recursive: true, force: true });
  await t?.teardown();
});

const listed = () => t.run(async () => (await AppManager.headers()).some((a) => a.name === app));
const remote = (url: string) => {
  if (!fs.existsSync(path.join(appDir, ".git"))) execFileSync("git", ["init", "-q"], { cwd: appDir });
  try { execFileSync("git", ["remote", "remove", "origin"], { cwd: appDir, stdio: "ignore" }); } catch { /* none yet */ }
  execFileSync("git", ["remote", "add", "origin", url], { cwd: appDir });
};
const gitAnswer = () => new Response("001e# service=git-upload-pack", { headers: { "content-type": "application/x-git-upload-pack-advertisement" } });

test("a remote's address never carries its credentials", () => {
  assert.equal(anonymousUrl("https://user:token@git.test/me/shop.git"), "https://git.test/me/shop.git");
  assert.equal(anonymousUrl("git@git.test:me/shop.git"), "https://git.test/me/shop.git");
  assert.equal(anonymousUrl("ssh://git@git.test:22/me/shop"), "https://git.test/me/shop.git");
  assert.equal(anonymousUrl("/srv/shop.git"), null);
  assert.equal(anonymousUrl(""), null);
});

test("a workspace that runs itself sees every app", async () => {
  assert.equal(await listed(), true);
});

test("managed: an app without a repository is private, neither listed nor installed", async () => {
  await tenant.saveTenant({ name: t.name, managedBy: { name: "Acme Cloud" } });
  assert.equal(await appVisibility(app), "private");
  assert.equal(await listed(), false);
  await assert.rejects(t.run(async () => assertOffered(app)), /not available for this workspace. Ask Acme Cloud/);
});

test("the repository decides: it is asked without credentials", async () => {
  remote("https://user:secret@git.test/me/closed.git");
  assert.equal(await appVisibility(app), "private");

  host = gitAnswer;
  remote("git@git.test:me/open.git");
  assert.equal(await appVisibility(app), "public");
  assert.equal(await listed(), true);
  assert.ok(asked.every(({ url, init }) => !url.includes("secret") && !init?.headers));
  const before = asked.length;
  await listed();
  assert.equal(asked.length, before, "the answer is remembered");
});

test("a sign-in page is not a public repository, and a host that is down leaves it private", async () => {
  host = () => new Response("<html>", { headers: { "content-type": "text/html" } });
  remote("https://git.test/me/login.git");
  assert.equal(await appVisibility(app), "private");
  host = () => { throw new Error("offline"); };
  remote("https://git.test/me/offline.git");
  assert.equal(await appVisibility(app), "private");
});

test("the owner's choice wins over the repository, and can be taken back", async () => {
  chooseVisibility(app, "public");
  assert.equal(await listed(), true);
  chooseVisibility(app, "private");
  assert.equal(await listed(), false);
  chooseVisibility(app, null);
  assert.equal(app in visibilityChoices(), false);
});

test("the control plane sees and installs it there; from then on the workspace has it", async () => {
  const outside = <T,>(fn: () => Promise<T>) => requestContext.run({ tenant: { name: t.name }, operator: { tenant: "cp", user: "ana" } } as any, fn);
  assert.ok(await outside(async () => (await AppManager.headers()).some((a) => a.name === app)));

  const { id }: any = await outside(() => startTenantAppsJob(t.name, "install", [app]));
  for (;;) {
    const job = getJob(id)!;
    if (!["queued", "running"].includes(job.state)) { assert.equal(job.state, "completed", job.error || ""); break; }
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(await listed(), true);
  const { apps }: any = await outside(() => tenantApps(t.name));
  assert.ok(apps.find((a) => a.name === app).installed);
});

test("deciding it works with the source locked, and only from the control plane", async () => {
  // On whatever config/core.json says (it wins over the environment).
  const file = path.join(process.cwd(), "packages/loopar/core/config/core-config.ts");
  const config = { ...await import(file) };
  mock.module(file, () => ({ ...config, sourceLockEnabled: () => true }));
  try {
    const locked = (action: string) => t.run(async () => isSourceLockedAction("App Manager", action));
    assert.equal(await locked("visibility"), true);
    await tenant.saveTenant({ name: t.name, controlPlane: true });
    assert.equal(await locked("visibility"), false);
    assert.equal(await locked("commit"), true, "the lock is on");
  } finally {
    mock.module(file, () => config);
    await tenant.saveTenant({ name: t.name, controlPlane: false });
  }
});
