import { test, after } from "node:test";
import assert from "node:assert/strict";
import { S3Driver } from "../../packages/loopar/core/global/storage/s3-driver.ts";

// A minimal S3 stand-in: path-style PUT/GET/DELETE on an in-memory bucket.
// It doesn't verify signatures — it checks what the driver sends.
const objects = new Map<string, { body: ArrayBuffer; type: string | null }>();
const requests: string[] = [];
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const url = new URL(req.url);
    const key = decodeURIComponent(url.pathname);
    const signed = req.headers.get("authorization")?.startsWith("AWS4-HMAC-SHA256") || url.searchParams.has("X-Amz-Signature");
    requests.push(`${req.method} ${key}${signed ? "" : " (unsigned)"}`);
    if (req.method === "PUT") {
      objects.set(key, { body: await req.arrayBuffer(), type: req.headers.get("content-type") });
      return new Response(null, { headers: { etag: '"x"' } });
    }
    if (req.method === "GET") {
      const o = objects.get(key);
      return o ? new Response(o.body, { headers: { "content-type": o.type || "" } }) : new Response("missing", { status: 404 });
    }
    if (req.method === "DELETE") {
      objects.delete(key);
      return new Response(null, { status: 204 });
    }
    return new Response("unsupported", { status: 400 });
  },
});
after(() => server.stop(true));

const endpoint = `http://127.0.0.1:${server.port}`;
const image = Buffer.from(await Bun.file(new URL("../../public/images/empty.jpg", import.meta.url)).arrayBuffer());
const driver = (public_url: string | null) =>
  new S3Driver({ endpoint, region: "auto", bucket: "b", access_key: "AK", secret_key: "SK", public_url, folder_root: "loopar" });

test("upload: original + thumbnail under tenant/app/visibility, keeping the file name", async () => {
  objects.clear(); requests.length = 0;
  const r = await driver("https://cdn.example.com").upload({ buffer: image, originalName: "Mi foto.jpg", app: "web", visibility: "public", contentType: "image/jpeg" });
  assert.match(r.externalId, /^loopar\/[^/]+\/web\/public\/[0-9a-f]{10}\/Mi foto\.jpg$/);
  assert.equal(r.storedName, "Mi foto.jpg");
  assert.equal(r.bytes, image.length);
  assert.equal(r.src, `https://cdn.example.com/${r.externalId.split("/").map(encodeURIComponent).join("/")}`);
  const keys = [...objects.keys()];
  assert.deepEqual(keys, [`/b/${r.externalId}`, `/b/${r.externalId.replace("/Mi foto.jpg", "/thumbnails/Mi foto.jpg")}`]);
  assert.equal(objects.get(keys[0])!.type, "image/jpeg");
  assert.ok(requests.every((line) => !line.endsWith("(unsigned)")));
});

test("small transforms deliver the thumbnail; private buckets get presigned links", async () => {
  objects.clear();
  const d = driver(null);
  const r = await d.upload({ buffer: image, originalName: "a.jpg", app: null, visibility: "private", contentType: "image/jpeg" });
  assert.match(r.src, /X-Amz-Signature=/);
  const thumb = d.deliveryUrl({ src: r.src, externalId: r.externalId, transform: { width: 200, height: 200 } });
  assert.match(thumb, /\/thumbnails\/a\.jpg\?/);
  const res = await fetch(thumb);
  assert.equal(res.status, 200);
  assert.ok((await res.arrayBuffer()).byteLength > 0);
});

test("delete removes the object and its thumbnail; a missing key is not an error", async () => {
  objects.clear();
  const d = driver("https://cdn.example.com");
  const r = await d.upload({ buffer: image, originalName: "b.jpg", app: null, visibility: "public", contentType: "image/jpeg" });
  await d.delete({ externalId: r.externalId });
  assert.equal(objects.size, 0);
  await d.delete({ externalId: r.externalId });
});
