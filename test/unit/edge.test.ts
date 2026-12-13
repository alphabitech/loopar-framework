import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { generateKeyPem, createCsr, publicJwk, jwkThumbprint } from "../../packages/loopar/core/edge/acme.ts";
import { CertStore, isSafeDomain } from "../../packages/loopar/core/edge/cert-store.ts";
import { Edge, isPublicDomain, pathMatches, hostOf } from "../../packages/loopar/core/edge/edge.ts";

let dir;
before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-edge-")); });
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test("CSR: valid signature over the request, every domain in subjectAltName", () => {
  const keyPem = generateKeyPem();
  const der = createCsr(keyPem, ["shop.example.com", "www.shop.example.com"]);
  // Outer SEQUENCE: info, algorithm, signature. Verify the signature over info.
  const readTlv = (buf, at) => {
    let len = buf[at + 1], hdr = 2;
    if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = (len << 8) | buf[at + 2 + i]; hdr = 2 + n; }
    return { start: at, body: at + hdr, end: at + hdr + len };
  };
  const outer = readTlv(der, 0);
  const info = readTlv(der, outer.body);
  const algo = readTlv(der, info.end);
  const sig = readTlv(der, algo.end);
  const signature = der.subarray(sig.body + 1, sig.end); // skip the BIT STRING's unused-bits byte
  assert.ok(crypto.verify("sha256", der.subarray(info.start, info.end), { key: crypto.createPublicKey(keyPem), dsaEncoding: "der" }, signature));
  const text = der.toString("latin1");
  assert.ok(text.includes("shop.example.com") && text.includes("www.shop.example.com"));
  assert.throws(() => createCsr(keyPem, []));
});

test("JWK thumbprint: RFC 7638 canonical form, stable for a key", () => {
  const keyPem = generateKeyPem();
  const jwk = publicJwk(keyPem);
  assert.deepEqual(Object.keys(jwk).sort(), ["crv", "kty", "x", "y"]);
  const expected = crypto.createHash("sha256").update(`{"crv":"P-256","kty":"EC","x":"${jwk.x}","y":"${jwk.y}"}`).digest("base64url");
  assert.equal(jwkThumbprint(jwk), expected);
  assert.equal(jwkThumbprint(publicJwk(keyPem)), expected);
});

test("domains: only public names are managed; nothing unsafe reaches the file system", () => {
  for (const d of ["shop.example.com", "loopar.build", "a-b.c.io"]) assert.ok(isPublicDomain(d), d);
  for (const d of ["localhost", "site.localhost", "10.0.0.1", "printer.local", "x.test", "../etc", "a/b.com", "", "nodot"]) {
    assert.ok(!isPublicDomain(d), d);
  }
  assert.ok(!isSafeDomain("../../x.com"));
  assert.throws(() => new CertStore(dir).read("../evil.com"));
});

test("redirect paths match exactly, or with * wildcards", () => {
  assert.ok(pathMatches("/old", "/old"));
  assert.ok(!pathMatches("/old", "/old/x"));
  assert.ok(pathMatches("/old*", "/old/x"));
  assert.ok(pathMatches("/a/*/c", "/a/b/c"));
  assert.ok(!pathMatches("/a.b", "/aXb"));
});

test("hostOf strips the port and lowercases", () => {
  assert.equal(hostOf(new Request("http://x/", { headers: { host: "Shop.Example.com:8080" } })), "shop.example.com");
  assert.equal(hostOf(new Request("http://[::1]:80/")), "[::1]");
});

test("store: a failure backs off exponentially, capped, and never touches the stored certificate", () => {
  const store = new CertStore(path.join(dir, "backoff"));
  const t0 = Date.parse("2026-01-01T00:00:00Z");
  const s1 = store.recordFailure("shop.example.com", "dns", t0);
  assert.equal(Date.parse(s1.nextAttempt) - t0, 5 * 60_000);
  const s2 = store.recordFailure("shop.example.com", "dns", t0);
  assert.equal(Date.parse(s2.nextAttempt) - t0, 10 * 60_000);
  for (let i = 0; i < 20; i++) store.recordFailure("shop.example.com", "dns", t0);
  assert.equal(Date.parse(store.state("shop.example.com").nextAttempt) - t0, 12 * 3_600_000);
  assert.equal(store.read("shop.example.com"), null);
  // A certificate that doesn't match its key is refused before anything is written.
  assert.throws(() => store.write("shop.example.com", generateKeyPem(), "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n", "x"));
  assert.ok(!fs.existsSync(path.join(store.root, "live", "shop.example.com", "cert.pem")));
});

test("store: the account key is kept per CA, owner-only", () => {
  const store = new CertStore(path.join(dir, "accounts"));
  store.saveAccount({ directoryUrl: "https://acme.example/dir", keyPem: "k", url: "u", email: null });
  assert.equal(store.account("https://acme.example/dir").url, "u");
  assert.equal(store.account("https://other.example/dir"), null);
  const file = fs.readdirSync(path.join(store.root, "accounts"))[0];
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(store.root, "accounts", file)).mode & 0o777, 0o600);
});

test("edge :80 answers challenges, tenant redirects, unknown hosts, and forwards the rest", async () => {
  const edge = new Edge({
    config: { directoryUrl: "http://127.0.0.1:1/dir", email: null, httpPort: 0, httpsPort: 0, renewBeforeDays: 30, preflight: false, redirectHttp: true, https: true },
    handler: (req) => new Response(`app ${hostOf(req)}`),
    routes: () => ({ domains: ["shop.example.com"], redirects: [{ host: "shop.example.com", path: "/old*", to: "https://new.example.com/" }] }),
    store: new CertStore(path.join(dir, "serve")),
    log: () => {}, warn: () => {},
  });
  // No certificates and an unreachable CA: :80 serves, issuance fails quietly with backoff.
  await edge.start();
  await edge.renew();
  const base = `http://127.0.0.1:${edge.httpServer.port}`;
  const get = (p, host = "shop.example.com") => fetch(`${base}${p}`, { headers: { host }, redirect: "manual" });

  assert.equal(await (await get("/x")).text(), "app shop.example.com");
  const r = await get("/old/page?q=1");
  assert.equal(r.status, 308);
  assert.equal(r.headers.get("location"), "https://new.example.com/old/page?q=1");
  assert.equal((await get("/", "nobody.example.com")).status, 404);
  assert.equal((await get("/.well-known/acme-challenge/nope")).status, 404);
  assert.equal(edge.httpsServer, null);
  const [status] = edge.status();
  assert.equal(status.domain, "shop.example.com");
  assert.ok(status.lastError && status.nextAttempt);
  await edge.stop();
});

test("a challenge published by another core (overlap reload) is answered from disk", async () => {
  const store = new CertStore(path.join(dir, "shared"));
  const edge = new Edge({
    config: { directoryUrl: "http://127.0.0.1:1/dir", email: null, httpPort: 0, httpsPort: 0, renewBeforeDays: 30, preflight: false, redirectHttp: true, https: true },
    handler: () => new Response("app"),
    routes: () => ({ domains: [], redirects: [] }),
    store, log: () => {}, warn: () => {},
  });
  await edge.start();
  store.putChallenge("tok_123-abc", "tok_123-abc.thumb");
  const url = `http://127.0.0.1:${edge.httpServer.port}/.well-known/acme-challenge/`;
  assert.equal(await (await fetch(`${url}tok_123-abc`)).text(), "tok_123-abc.thumb");
  store.dropChallenge("tok_123-abc");
  assert.equal((await fetch(`${url}tok_123-abc`)).status, 404);
  assert.equal((await fetch(`${url}..%2F..%2Fetc`)).status, 404);
  await edge.stop();
});

test("with HTTPS off the edge serves :80 only: no CA, no certificates, the probe answers", async () => {
  const edge = new Edge({
    config: { directoryUrl: "http://127.0.0.1:1/dir", email: null, httpPort: 0, httpsPort: 0, renewBeforeDays: 30, preflight: false, redirectHttp: true, https: false },
    handler: (req) => new Response(`app ${hostOf(req)}`),
    routes: () => ({ domains: ["shop.example.com", "dev.localhost"], redirects: [] }),
    isKnownHost: (host) => host === "shop.example.com" || host === "dev.localhost",
    store: new CertStore(path.join(dir, "no-https")),
    log: () => {}, warn: () => {},
  });
  await edge.start();
  await edge.renew();
  const base = `http://127.0.0.1:${edge.httpServer.port}`;
  assert.equal(await (await fetch(`${base}/.well-known/loopar-edge`)).text(), "loopar");
  assert.equal(await (await fetch(`${base}/desk`, { headers: { host: "dev.localhost" } })).text(), "app dev.localhost");
  assert.equal(edge.httpsServer, null);
  assert.equal(edge.status()[0].lastError, null);
  await edge.stop();
});
