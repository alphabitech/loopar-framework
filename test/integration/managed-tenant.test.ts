/**
 * A workspace run from a control plane: its files go to the storage the
 * control plane lends it, within the space it has; its desk knows who manages
 * it and what was done to its apps; and only its own desk uninstalls them.
 */
import "loopar";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loopar, tenant, tenantStorageUsage } from "loopar";
import { bootTestTenant, type TestTenant } from "loopar/testing";
import { freeStorage } from "loopar/core/auth/tenant-limits";
import { getJob } from "loopar/core/jobs/jobs";
import { readAppHistory, recordAppChange } from "loopar/core/document/app-history";
import { storageGrant, refreshStorage, lentFiles, purgeInherited } from "loopar/core/global/storage/inherited";
import { startRestoreJob, backupJob } from "loopar/core/backup/core-ops";
import { createBackup } from "loopar/core/backup/engine";

const { startTenantAppsJob, tenantApps } = await import(path.join(process.cwd(), "apps/loopar/modules/developer/entities/tenant-manager/tenant-apps.ts"));

// An S3 stand-in: PUT, DELETE and ListObjectsV2, two keys per page.
const objects = new Set<string>();
const keysUsed = new Set<string>();
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const url = new URL(req.url);
    const key = decodeURIComponent(url.pathname).replace(/^\/b\/?/, "");
    keysUsed.add(/Credential=([^/]+)/.exec(req.headers.get("authorization") || "")?.[1] || "");
    if (req.method === "PUT") { await req.arrayBuffer(); objects.add(key); return new Response(null, { headers: { etag: '"x"' } }); }
    if (req.method === "DELETE") { objects.delete(key); return new Response(null, { status: 204 }); }
    if (req.method === "GET" && !key) {
      const prefix = url.searchParams.get("prefix") || "";
      const found = [...objects].filter((k) => k.startsWith(prefix));
      const page = found.slice(0, 2).map((k) => `<Contents><Key>${k}</Key><Size>1</Size></Contents>`).join("");
      return new Response(`<?xml version="1.0"?><ListBucketResult><Name>b</Name><Prefix>${prefix}</Prefix><KeyCount>${Math.min(2, found.length)}</KeyCount><MaxKeys>1000</MaxKeys><IsTruncated>${found.length > 2}</IsTruncated>${page}</ListBucketResult>`,
        { headers: { "content-type": "application/xml" } });
    }
    return new Response("unsupported", { status: 400 });
  },
});

let cp: TestTenant, t: TestTenant;
before(async () => {
  cp = await bootTestTenant();
  await tenant.saveTenant({ name: cp.name, controlPlane: true });
  t = await bootTestTenant({ name: `__loopar_wizard_${process.pid}__`, entities: { "Probe Item": { fields: [{ name: "price", format: "decimal" }] } } });
});
after(async () => { await t?.teardown(); await cp?.teardown(); server.stop(true); });

const image = Buffer.from(await Bun.file(new URL("../../public/images/empty.jpg", import.meta.url)).arrayBuffer());
let n = 0;
const upload = (buffer = image, visible = "public") => t.run(async () => {
  const file: any = await loopar.newDocument("File Manager");
  file.visible = visible;
  const originalname = `f${++n}.${buffer === image ? "jpg" : "bin"}`;
  file.reqUploadFile = { originalname, buffer, size: buffer.length, mimetype: buffer === image ? "image/jpeg" : "application/octet-stream" };
  await file.save();
  return file;
});
const remove = (name: string) => t.run(async () => {
  const file: any = await loopar.newDocument("File Manager");
  file.name = name;
  await file.delete();
});
const finished = async (id: string) => {
  for (;;) {
    const job = getJob(id)!;
    if (!["queued", "running"].includes(job.state)) return job;
    await new Promise((r) => setTimeout(r, 50));
  }
};
const setS3 = (access_key: string) => cp.run(async () => {
  const s3: any = await loopar.getDocument("S3 Storage");
  Object.assign(s3, { endpoint: `http://127.0.0.1:${server.port}`, region: "auto", bucket: "b", access_key, secret_key: "SK", public_url: "https://files.example.com", folder_root: "loopar" });
  await s3.save();
});

test("without a grant nothing changes: files stay on this server", async () => {
  await setS3("AK1");
  assert.equal((await upload()).storage_driver, "local");
  assert.equal(objects.size, 0);
});

test("a workspace can't be lent the storage of a tenant that is not a control plane", async () => {
  await tenant.saveTenant({ name: t.name, storage: storageGrant(t.name, "somebody", "S3 Storage") });
  await refreshStorage(t.name);
  assert.equal(await t.run(async () => loopar.storage.active.name), "local");
});

let folder = "";
test("lent: new public files go to the control plane's bucket, in a folder of its own; private ones don't", async () => {
  const grant = storageGrant(t.name, cp.name, "S3 Storage");
  folder = grant.folder;
  await tenant.saveTenant({ name: t.name, storage: grant });
  await refreshStorage(t.name);

  const file = await upload();
  assert.equal(file.storage_driver, "inherited");
  assert.ok(file.external_id.startsWith(`loopar/${folder}/shared/public/`), file.external_id);
  assert.match(JSON.parse(file.file_ref)[0].src, /^https:\/\/files\.example\.com\/loopar\//);
  assert.equal(objects.size, 2, "original and thumbnail");
  assert.equal((await upload(image, "private")).storage_driver, "local");
  assert.equal(lentFiles(t.name), 1);
});

test("the workspace's own config and storages never hold the credentials", async () => {
  assert.ok(!fs.readFileSync(path.join("sites", t.name, "config.json"), "utf8").includes("AK1"));
  await t.run(async () => {
    const own: any = await loopar.getDocument("S3 Storage");
    assert.ok(!own.access_key && !own.bucket);
  });
});

test("new keys in the control plane reach the workspaces that borrow it", async () => {
  await setS3("AK2");
  keysUsed.clear();
  await upload();
  assert.deepEqual([...keysUsed], ["AK2"]);
});

test("its own storage, when it chooses one, wins for new files; the lent ones are still deleted where they are", async () => {
  const lent = await upload();
  await t.run(async () => {
    const own: any = await loopar.getDocument("S3 Storage");
    Object.assign(own, { endpoint: `http://127.0.0.1:${server.port}`, region: "auto", bucket: "b", access_key: "OWN", secret_key: "SK", folder_root: "mine" });
    await own.save();
    const settings: any = await loopar.getDocument("System Settings");
    settings.active_storage = "S3 Storage";
    await settings.save();
  });
  assert.equal((await upload()).storage_driver, "s3");
  await remove(lent.name);
  assert.ok(!objects.has(lent.external_id));
  await t.run(async () => {
    const settings: any = await loopar.getDocument("System Settings");
    settings.active_storage = "Local";
    await settings.save();
  });
  assert.equal(await t.run(async () => loopar.storage.active.name), "inherited");
});

test("storage limit: refuses what doesn't fit, deletes nothing, and a deleted file gives its space back", async () => {
  const mb = 1024 ** 2;
  const free = Buffer.alloc(3 * mb, 1);
  const big = await upload(free);
  const { used } = tenantStorageUsage(t.name);
  assert.ok(used > 3 * mb && used < 4 * mb, String(used));

  // Just under 1 GB in use: a sparse file, counted by its size.
  const filler = path.join("sites", t.name, "uploads", "public", "filler.bin");
  fs.writeFileSync(filler, "");
  fs.truncateSync(filler, 1024 * mb - used - mb);
  freeStorage(t.name); // written behind its back: count again
  await tenant.saveTenant({ name: t.name, limits: { storage_gb: 1 } });

  const stored = objects.size;
  await assert.rejects(upload(Buffer.alloc(2 * mb, 2)), /includes 1 GB for files/);
  assert.equal(objects.size, stored, "nothing was sent");
  await upload(Buffer.alloc(mb / 2, 3));
  await remove(big.name);
  await upload(Buffer.alloc(2 * mb, 4));

  const explorer = await t.run(async () => (await loopar.newDocument("File Manager") as any).browse({}));
  assert.equal(explorer.storage.limit, 1024 * mb);
  assert.ok(explorer.storage.used <= explorer.storage.limit);
  fs.rmSync(filler);
  await tenant.saveTenant({ name: t.name, limits: {} });
  assert.equal((await t.run(async () => (await loopar.newDocument("File Manager") as any).browse({}))).storage, null);
});

test("history: who updated what, and from where", async () => {
  const versions = readAppHistory(t.name);
  assert.ok(versions.some((e) => e.action === "install" && e.app === t.app && e.to === "0.0.1"), "installs are written");

  await t.run(() => loopar.db.qx()("App").where({ name: t.app }).update({ version: "0.0.0" }));
  const { id } = await cp.run(() => startTenantAppsJob(t.name, "update", [t.app]));
  assert.equal((await finished(id)).state, "completed");
  const [last] = readAppHistory(t.name);
  assert.deepEqual({ ...last, at: null, user: null }, { at: null, action: "update", app: t.app, from: "0.0.0", to: "0.0.1", user: null, via: cp.name });
  assert.deepEqual((await cp.run(() => tenantApps(t.name))).history[0], last);
});

test("managed: the control plane updates its apps but doesn't uninstall them; its own desk does", async () => {
  await tenant.saveTenant({ name: t.name, managedBy: { name: "Acme Cloud", url: "https://acme.test" } });
  await assert.rejects(cp.run(() => startTenantAppsJob(t.name, "uninstall", [t.app])), /managed by Acme Cloud/);

  await tenant.saveTenant({ name: t.name, managedBy: null });
  assert.equal(tenant.readTenant(t.name)!.managedBy, null);
  await tenant.saveTenant({ name: t.name, managedBy: { name: "Acme Cloud", url: "javascript:alert(1)" } });
  assert.deepEqual(tenant.readTenant(t.name)!.managedBy, { name: "Acme Cloud", url: "" }, "only http(s) links");

  await t.run(async () => (await loopar.getDocument("App", t.app!) as any).unInstall());
  const [last] = readAppHistory(t.name);
  assert.equal(last.action, "uninstall");
  assert.equal(last.via, null);
});

test("a restore keeps the history written after the backup, and is part of it", async () => {
  const backup: any = await createBackup({ root: process.cwd(), tenant: t.name, kind: "manual", settings: { include_files: true } as any });
  recordAppChange({ action: "update", app: "after-the-backup" }, t.name);
  startRestoreJob({ tenant: t.name, file: backup.file, settings: { include_files: true } as any });
  while (!backupJob(t.name)!.finishedAt) await new Promise((r) => setTimeout(r, 100));
  assert.equal(backupJob(t.name)!.error, null);
  const [restored, previous] = readAppHistory(t.name);
  assert.equal(restored.action, "restore");
  assert.equal(restored.note, backup.file);
  assert.equal(previous.app, "after-the-backup");
});

test("purge removes the workspace's whole folder and nobody else's, and not while another workspace shares it", async () => {
  objects.add(`loopar/${folder}-other/shared/public/x/keep.jpg`);
  const mine = () => [...objects].filter((k) => k.startsWith(`loopar/${folder}/`)).length;
  assert.ok(mine() > 2, "more than one page");

  await tenant.saveTenant({ name: cp.name, storage: tenant.readTenant(t.name)!.storage });
  assert.equal(await purgeInherited(t.name), 0);
  await tenant.saveTenant({ name: cp.name, storage: null });

  assert.ok(await purgeInherited(t.name) > 2);
  assert.equal(mine(), 0);
  assert.ok(objects.has(`loopar/${folder}-other/shared/public/x/keep.jpg`));
});
