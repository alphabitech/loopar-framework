/**
 * The edge end to end against an ACME CA (test/support/fake-acme-ca.ts):
 * account, orders, http-01 on the edge's :80, certificates served by SNI on
 * :443 (HTTP/2, HTTP/1.1 and WebSockets), hot swap when a domain is added,
 * drain, restart without reissuing, and a
 * failing domain that doesn't affect the others. Needs the OpenSSL 3 CLI
 * (the fake CA signs with it); skipped otherwise.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { startFakeCa } from "../support/fake-acme-ca.ts";
import { Edge } from "../../packages/loopar/core/edge/edge.ts";
import { CertStore } from "../../packages/loopar/core/edge/cert-store.ts";

const openssl3 = /OpenSSL 3/.test(spawnSync("openssl", ["version"], { encoding: "utf8" }).stdout || "");
const curlOk = spawnSync("curl", ["--version"]).status === 0;
const skip = !openssl3 || !curlOk ? "needs the OpenSSL 3 and curl CLIs" : false;

const HTTP = 18000 + Math.floor(Math.random() * 500);
const HTTPS = HTTP + 1000;
let tmp, ca, domains, edge;
/** Set: the handler waits for release() (a request in flight). */
let slow = null;

/** curl with the domain resolved to localhost (no DNS) and the fake CA trusted. */
async function httpsGet(domain, ...flags) {
  const p = Bun.spawn(["curl", "-s", "--max-time", "5", "--noproxy", "*", "--resolve", `${domain}:${HTTPS}:127.0.0.1`,
    "--cacert", ca.caCrt, ...flags, `https://${domain}:${HTTPS}/`], { stdout: "pipe", stderr: "pipe" });
  const out = await new Response(p.stdout).text();
  return (await p.exited) === 0 ? out : `curl failed (${p.exitCode})`;
}

const makeEdge = (body) => new Edge({
  config: { directoryUrl: ca.directoryUrl, email: "ops@example.com", httpPort: HTTP, httpsPort: HTTPS, renewBeforeDays: 30, preflight: false, redirectHttp: true, https: true },
  handler: async (req, server) => {
    if (req.headers.get("upgrade") === "websocket" && server.upgrade(req, { data: undefined })) return;
    if (slow) await new Promise((done) => { slow.release = done; slow.arrived(); });
    return new Response(`${body} ${new URL(req.url).protocol}`);
  },
  serveOptions: { websocket: { message: (ws, text) => { ws.send(`echo ${text}`); } } },
  routes: () => ({ domains, redirects: [] }),
  store: new CertStore(path.join(tmp, "certs")),
  log: () => {}, warn: () => {},
});

before(() => {
  if (skip) return;
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-edge-acme-"));
  ca = startFakeCa({ dir: path.join(tmp, "ca"), validatePort: HTTP });
  domains = ["shop.example.com", "shop.localhost"];
});

after(async () => {
  await edge?.stop();
  ca?.server.stop(true);
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});

test("issues a certificate and serves it over TLS", { skip }, async () => {
  edge = makeEdge("app");
  await edge.start();
  await edge.renew();
  assert.equal(ca.stats.issued, 1);
  assert.ok(ca.stats.badNonces > 0, "the client retried rejected nonces");
  assert.equal(await httpsGet("shop.example.com"), "app https:");
  const [s] = edge.status();
  assert.equal(s.domain, "shop.example.com");
  assert.ok(s.served && s.daysLeft >= 89);
});

test("the same port speaks HTTP/2, HTTP/1.1 and WebSockets", { skip }, async () => {
  const version = ["-w", " %{http_version}"];
  assert.equal(await httpsGet("shop.example.com", "--http2", ...version), "app https: 2");
  assert.equal(await httpsGet("shop.example.com", "--http1.1", ...version), "app https: 1.1");

  const ws = new WebSocket(`wss://127.0.0.1:${HTTPS}/`, {
    headers: { host: `shop.example.com:${HTTPS}` },
    tls: { rejectUnauthorized: false },
  } as any);
  const answer = await new Promise((resolve, reject) => {
    ws.onopen = () => ws.send("hi");
    ws.onmessage = (e) => resolve(e.data);
    ws.onerror = () => reject(new Error("websocket failed"));
  });
  ws.close();
  assert.equal(answer, "echo hi");
});

test("a new domain is issued on sync; the others keep being served", { skip }, async () => {
  domains = [...domains, "blog.example.com"];
  edge.sync();
  await edge.renew();
  assert.equal(await httpsGet("blog.example.com"), "app https:");
  assert.equal(await httpsGet("shop.example.com"), "app https:");
});

test("a domain the CA can't validate fails alone, with backoff", { skip }, async () => {
  domains = [...domains, "broken.example.com"];
  edge.sync();
  await edge.renew();
  const broken = edge.status().find((s) => s.domain === "broken.example.com");
  assert.ok(broken.lastError && broken.nextAttempt && !broken.served);
  assert.equal(await httpsGet("shop.example.com"), "app https:");
  // In backoff: another pass doesn't hit the CA again.
  const validations = ca.stats.validations;
  await edge.renew();
  assert.equal(ca.stats.validations, validations);
});

test("drain lets a request in flight end and refuses new ones", { skip }, async () => {
  const arrived = new Promise<void>((resolve) => { slow = { arrived: resolve }; });
  const inFlight = httpsGet("shop.example.com", "--http2");
  await arrived;
  const drained = edge.drain();
  slow.release();
  slow = null;
  assert.equal(await inFlight, "app https:");
  await drained;
  assert.match(await httpsGet("shop.example.com"), /curl failed/);
});

test("a restart serves the stored certificates without reissuing", { skip }, async () => {
  const issued = ca.stats.issued;
  await edge.stop();
  edge = makeEdge("again");
  await edge.start();
  await edge.renew();
  assert.equal(await httpsGet("shop.example.com"), "again https:");
  assert.equal(ca.stats.issued, issued);
});
