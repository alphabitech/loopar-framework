// The page cache answers a kept page ready-made (ETag + compressed variants
// made once), and text files on disk are compressed once per encoding.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HttpRequest } from "loopar/core/server/http/request";
import { HttpResponse } from "loopar/core/server/http/response";
import { encodedFile } from "loopar/core/server/http/compress";
import { answerCached as answerFromCache } from "loopar/core/server/http/cached-response";

const html = "<!doctype html><html><body>" + "<p>Loopar page cache</p>".repeat(400) + "</body></html>";

function exchange(headers: Record<string, string> = {}, method = "GET") {
  const req = new HttpRequest(new Request("http://site.test/", { method, headers }), "127.0.0.1");
  const res = new HttpResponse(req, { compress: true });
  return { req, res };
}

const entry = () => ({ at: Date.now(), gen: 0, status: 200, type: "text/html; charset=utf-8", body: html, bytes: Buffer.byteLength(html) });

test("a hit is sent compressed with zstd when accepted, with its ETag", async () => {
  const hit = entry();
  const { req, res } = exchange({ "accept-encoding": "gzip, zstd" });
  answerFromCache(hit, req, res);
  const response = await res.done;
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-encoding"), "zstd");
  assert.match(response.headers.get("etag") || "", /^W\/"[0-9a-f]+-[0-9a-z]+"$/);
  assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
  const body = new Uint8Array(await response.arrayBuffer());
  assert.equal(new TextDecoder().decode(Bun.zstdDecompressSync(body)), html);
  assert.equal(Number(response.headers.get("content-length")), body.length);
});

test("each variant is compressed once and reused", async () => {
  const hit = entry();
  for (let i = 0; i < 3; i++) {
    const { req, res } = exchange({ "accept-encoding": "gzip" });
    answerFromCache(hit, req, res);
    const response = await res.done;
    assert.equal(response.headers.get("content-encoding"), "gzip");
    assert.equal(new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await response.arrayBuffer()))), html);
  }
  const first = (hit as any).variants.gzip;
  const { req, res } = exchange({ "accept-encoding": "gzip" });
  answerFromCache(hit, req, res);
  await res.done;
  assert.equal((hit as any).variants.gzip, first, "the same bytes, not compressed again");
  assert.ok(hit.bytes > Buffer.byteLength(html), "the variant counts in the entry's size");
});

test("no encoding accepted: the plain body", async () => {
  const hit = entry();
  const { req, res } = exchange({});
  answerFromCache(hit, req, res);
  const response = await res.done;
  assert.equal(response.headers.get("content-encoding"), null);
  assert.equal(await response.text(), html);
});

test("the client's ETag answers 304 without a body", async () => {
  const hit = entry();
  const first = exchange({ "accept-encoding": "zstd" });
  answerFromCache(hit, first.req, first.res);
  const etag = (await first.res.done).headers.get("etag")!;
  const again = exchange({ "accept-encoding": "zstd", "if-none-match": etag });
  answerFromCache(hit, again.req, again.res);
  const response = await again.res.done;
  assert.equal(response.status, 304);
  assert.equal((await response.arrayBuffer()).byteLength, 0);
});

test("the ETag of a hit is the one a fresh response would get", async () => {
  const hit = entry();
  const cached = exchange({});
  answerFromCache(hit, cached.req, cached.res);
  const fresh = exchange({});
  fresh.res.send(html);
  assert.equal((await cached.res.done).headers.get("etag"), (await fresh.res.done).headers.get("etag"));
});

test("HEAD gets the headers and no body", async () => {
  const hit = entry();
  const { req, res } = exchange({ "accept-encoding": "zstd" }, "HEAD");
  answerFromCache(hit, req, res);
  const response = await res.done;
  assert.equal(response.status, 200);
  assert.equal((await response.arrayBuffer()).byteLength, 0);
});

test("a text file is compressed once per encoding and again when it changes", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-compress-"));
  const file = path.join(dir, "logo.svg");
  fs.writeFileSync(file, "<svg>" + "<rect/>".repeat(500) + "</svg>");
  const a = await encodedFile(file, "1-1", "gzip");
  const b = await encodedFile(file, "1-1", "gzip");
  assert.equal(a, b, "answered from memory");
  assert.equal(new TextDecoder().decode(Bun.gunzipSync(a)), fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, "<svg>changed</svg>" + " ".repeat(2000));
  const c = await encodedFile(file, "2-2", "gzip");
  assert.notEqual(c, a);
  assert.equal(new TextDecoder().decode(Bun.gunzipSync(c)), fs.readFileSync(file, "utf8"));
  fs.rmSync(dir, { recursive: true, force: true });
});
