import { test } from "node:test";
import assert from "node:assert/strict";
import { optimizeImage } from "../../packages/loopar/core/global/storage/image-optimize.ts";

// A 1×1 PNG, scaled up by Bun.Image into the test images.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
const jpeg = async (w: number, h: number) => new Bun.Image(PIXEL).resize(w, h).jpeg({ quality: 90 }).buffer();

/** The JPEG with an APP1 Exif segment (what a phone writes: orientation, GPS…) right after SOI. */
function withExif(jpg: Buffer) {
  const payload = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), Buffer.from("MM\0*\0\0\0\x08", "latin1"), Buffer.from("secret-location", "latin1")]);
  const len = Buffer.alloc(2);
  len.writeUInt16BE(payload.length + 2);
  return Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xe1]), len, payload, jpg.subarray(2)]);
}

test("a small photo without metadata is stored byte for byte", async () => {
  const small = await jpeg(200, 100);
  assert.equal(await optimizeImage(small, "a.jpg"), small);
});

test("personal metadata is removed (the image is re-encoded)", async () => {
  const tagged = withExif(await jpeg(200, 100));
  const out = await optimizeImage(tagged, "a.jpg");
  assert.notEqual(out, tagged);
  assert.equal(out.includes(Buffer.from("secret-location")), false);
  assert.equal(out.includes(Buffer.from("Exif\0")), false);
  const meta = await new Bun.Image(out).metadata();
  assert.deepEqual([meta.width, meta.height, meta.format], [200, 100, "jpeg"]);
});

test("an oversized photo is scaled to 2560 on its longest side, in its own format", async () => {
  const big = await jpeg(3000, 2000);
  const meta = await new Bun.Image(await optimizeImage(big, "big.jpeg")).metadata();
  assert.deepEqual([meta.width, meta.height, meta.format], [2560, 1707, "jpeg"]);
});

test("formats it doesn't re-encode, and animations, go as they came", async () => {
  const tagged = withExif(await jpeg(10, 10));
  assert.equal(await optimizeImage(tagged, "a.gif"), tagged);
  const apng = Buffer.concat([PIXEL, Buffer.from("acTL", "latin1")]);
  assert.equal(await optimizeImage(apng, "a.png"), apng);
  const junk = Buffer.from("not an image");
  assert.equal(await optimizeImage(junk, "a.jpg"), junk);
});
