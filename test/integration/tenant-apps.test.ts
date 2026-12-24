/**
 * Tenant Manager › Apps: the control plane sees and updates the apps of
 * another tenant, in that tenant, one operation at a time.
 */
import "loopar";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { loopar } from "loopar";
import { bootTestTenant, type TestTenant } from "loopar/testing";
import { getJob, startJob } from "loopar/core/jobs/jobs";

const folder = path.join(process.cwd(), "apps/loopar/modules/developer/entities/tenant-manager");
const { tenantApps, startTenantAppsJob, inOrder } = await import(path.join(folder, "tenant-apps.ts"));

let t: TestTenant;
before(async () => {
  t = await bootTestTenant({ entities: { "Probe Item": { fields: [{ name: "price", format: "decimal" }] } } });
});
after(async () => { await t?.teardown(); });

const finished = async (id: string) => {
  for (;;) {
    const job = getJob(id)!;
    if (!["queued", "running"].includes(job.state)) return job;
    await new Promise((r) => setTimeout(r, 50));
  }
};
const versionOf = (app: string) => t.run(() => loopar.db.getValue("App", "version", app));
const behind = (app: string) => t.run(() => loopar.db.qx()("App").where({ name: app }).update({ version: "0.0.0" }));

test("lists the tenant's apps; a database at the code's version is not behind", async () => {
  const { installed, apps, outdated } = await tenantApps(t.name);
  assert.equal(installed, true);
  assert.equal(apps.find((a) => a.name === t.app).installed, 1);
  assert.deepEqual(outdated, []);
});

test("an app behind is updated in that tenant, from outside it", async () => {
  await behind(t.app!);
  assert.deepEqual((await tenantApps(t.name)).outdated, [t.app]);

  const { id, on } = await startTenantAppsJob(t.name, "update", [t.app]);
  assert.equal(on, t.name);
  const job = await finished(id);
  assert.equal(job.state, "completed", job.error || "");
  assert.equal(await versionOf(t.app!), "0.0.1");
  assert.deepEqual((await tenantApps(t.name)).outdated, []);
});

test("while the tenant runs an app operation of its own, the control plane waits its turn, and the other way round", async () => {
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  const own = await t.run(async () => startJob({ kind: "app", key: "app-lifecycle", run: () => held }));
  await assert.rejects(startTenantAppsJob(t.name, "update", [t.app]), /already being updated from its own desk/);
  release();
  await finished(own!.id!);

  await behind(t.app!);
  const { id } = await startTenantAppsJob(t.name, "update", [t.app]);
  await assert.rejects(t.run(async () => startJob({ kind: "app", key: "app-lifecycle", run: () => {} })), /being updated/);
  await finished(id);
});

test("refuses what can't be done before starting", async () => {
  await assert.rejects(startTenantAppsJob(t.name, "install", [t.app]), /already installed/);
  await assert.rejects(startTenantAppsJob(t.name, "update", ["no-such-app"]), /not available/);
  await assert.rejects(startTenantAppsJob(t.name, "uninstall", ["loopar"]), /not uninstalled/);
});

test("requirements go first, and a cycle doesn't hang", () => {
  const names = (rows) => inOrder(rows).map((r) => r.name);
  assert.deepEqual(names([{ name: "shop-extras", requires: ["shop"] }, { name: "shop" }, { name: "loopar" }]), ["loopar", "shop", "shop-extras"]);
  assert.deepEqual(names([{ name: "a", requires: ["b"] }, { name: "b", requires: ["a"] }]).sort(), ["a", "b"]);
});
