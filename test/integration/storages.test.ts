import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { loopar } from "loopar";
import { bootTestTenant } from "loopar/testing";

/**
 * Every configured storage is registered, not only the active one: a file is
 * read and deleted through the storage its mirror names, after the active
 * storage changes too. Files of a private bucket (presigned links that
 * expire) are referenced by their stable /assets path and get a fresh link
 * on every read.
 */

// A minimal S3 stand-in (path-style PUT/DELETE); `deny` answers AccessDenied.
const objects = new Set<string>();
let deny = false;
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const key = decodeURIComponent(new URL(req.url).pathname);
    if (deny) {
      return new Response('<?xml version="1.0"?><Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>',
        { status: 403, headers: { "content-type": "application/xml" } });
    }
    if (req.method === "PUT") { await req.arrayBuffer(); objects.add(key); return new Response(null, { headers: { etag: '"x"' } }); }
    if (req.method === "DELETE") { objects.delete(key); return new Response(null, { status: 204 }); }
    return new Response("unsupported", { status: 400 });
  },
});

let t;
before(async () => { t = await bootTestTenant(); });
after(async () => { await t?.teardown(); server.stop(true); });

const image = Buffer.from(await Bun.file(new URL("../../public/images/empty.jpg", import.meta.url)).arrayBuffer());

const setActive = async (name) => {
  const settings = await loopar.getDocument("System Settings");
  settings.active_storage = name;
  await settings.save();
};

const upload = async (originalname) => {
  const file = await loopar.newDocument("File Manager");
  file.reqUploadFile = { originalname, buffer: image, size: image.length, mimetype: "image/jpeg" };
  await file.save();
  return file;
};

const row = async (name) => {
  const fm = await loopar.newDocument("File Manager");
  return fm.readRoot(null).find((r) => r.name === name);
};

const remove = async (name) => {
  const fm = await loopar.newDocument("File Manager");
  fm.name = name;
  await fm.delete();
};

test("a filled-in storage is registered without being the active one", () => t.run(async () => {
  const s3 = await loopar.getDocument("S3 Storage");
  Object.assign(s3, {
    endpoint: `http://127.0.0.1:${server.port}`, region: "auto", bucket: "b",
    access_key: "AK", secret_key: "SK", public_url: "", folder_root: "loopar",
  });
  await s3.save();
  await setActive("Local");

  assert.ok(loopar.storage.registered.includes("s3"));
  assert.equal(loopar.storage.active.name, "local");
}));

test("Test connection writes a probe and says what is wrong when it fails", () => t.run(async () => {
  const s3 = await loopar.getDocument("S3 Storage");
  await s3.testConnection();
  assert.equal(objects.size, 0, "the probe is deleted");

  deny = true;
  try {
    await assert.rejects(() => s3.testConnection(), (err: any) =>
      err.status === 422 && /Object Read & Write/.test(err.message));
  } finally { deny = false; }
}));

test("private bucket: records keep the /assets path, reads get a fresh presigned link", () => t.run(async () => {
  await setActive("S3 Storage");
  const file = await upload(`photo-${Date.now()}.jpg`);
  const ref = JSON.parse(file.file_ref)[0];

  assert.equal(file.storage_driver, "s3");
  assert.equal(objects.size, 2, "original + thumbnail in the bucket");
  assert.equal(ref.src, `/assets/public/${encodeURIComponent(file.name)}`);
  assert.equal(ref.previewSrc, `/assets/public/thumbnails/${encodeURIComponent(file.name)}`);

  // The library hands out the same stable paths (a picker puts them in records).
  const listed = await row(file.name);
  assert.equal(listed.src, ref.src);
  assert.equal(listed.previewSrc, ref.previewSrc);

  // Reading the path asks the storage for a link minted now.
  const meta = { storage_driver: "s3", external_id: file.external_id, src: "stale" };
  assert.match(loopar.storage.urlsOf(meta).src, /X-Amz-Signature=/);
  assert.match(loopar.storage.urlsOf(meta).previewSrc, /\/thumbnails\/.*X-Amz-Signature=/);
}));

test("after switching to Local, S3 files are still read and deleted in the bucket", () => t.run(async () => {
  const name = (await upload(`switch-${Date.now()}.jpg`)).name;
  const before = objects.size;
  await setActive("Local");

  assert.equal(loopar.storage.active.name, "local");
  const meta = { storage_driver: "s3", external_id: (await row(name)).external_id, src: "stale" };
  assert.match(loopar.storage.urlsOf(meta).src, /X-Amz-Signature=/, "still served from the bucket");

  await remove(name);
  assert.equal(objects.size, before - 2, "original and thumbnail removed from the bucket");
  assert.equal(await row(name), undefined, "mirror gone");
}));

test("a file whose storage is no longer configured is not deleted halfway", () => t.run(async () => {
  await setActive("S3 Storage");
  const name = (await upload(`orphan-${Date.now()}.jpg`)).name;
  const before = objects.size;

  loopar.storage.replace([], null);
  try {
    await assert.rejects(() => remove(name), /not configured/);
    assert.ok(await row(name), "the mirror stays: the bytes are still in the bucket");
    assert.equal(objects.size, before);
  } finally {
    await loopar.applyStorage();
  }
  await remove(name);
  assert.equal(objects.size, before - 2);
}));
