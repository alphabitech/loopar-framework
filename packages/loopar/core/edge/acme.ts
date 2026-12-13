'use strict';

/**
 * ACME client (RFC 8555) — what Loopar needs to get certificates from
 * Let's Encrypt (or any ACME CA) for its own domains, with no dependency:
 * the JWS signatures and the CSR are built with node:crypto, which in Bun is
 * BoringSSL.
 *
 * Only the http-01 challenge: the edge answers the CA on :80 with
 * `/.well-known/acme-challenge/<token>` (see edge.ts). Keys are ECDSA P-256
 * (ES256) for both the account and the certificates.
 */

import crypto from 'node:crypto';

export const LETSENCRYPT = 'https://acme-v02.api.letsencrypt.org/directory';
export const LETSENCRYPT_STAGING = 'https://acme-staging-v02.api.letsencrypt.org/directory';

const b64u = (data: Buffer | Uint8Array | string) => Buffer.from(data).toString('base64url');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ─── Keys ───────────────────────────────────────────────────────────────────

/** A new ECDSA P-256 private key, PKCS#8 PEM. */
export function generateKeyPem(): string {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
}

/** Public JWK of an EC key, with only the members RFC 7638 hashes. */
export function publicJwk(keyPem: string) {
  const jwk = crypto.createPublicKey(keyPem).export({ format: 'jwk' }) as Record<string, string>;
  return { crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y };
}

/** RFC 7638 thumbprint (members in lexicographic order, no spaces). */
export function jwkThumbprint(jwk: { crv: string; kty: string; x: string; y: string }) {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return b64u(crypto.createHash('sha256').update(canonical).digest());
}

// ─── DER, just enough for a CSR ─────────────────────────────────────────────

function derLength(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  for (let v = n; v > 0; v >>= 8) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

const tlv = (tag: number, ...parts: Buffer[]) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), derLength(body.length), body]);
};
const seq = (...parts: Buffer[]) => tlv(0x30, ...parts);
const set = (...parts: Buffer[]) => tlv(0x31, ...parts);

function oid(dotted: string): Buffer {
  const [a, b, ...rest] = dotted.split('.').map(Number);
  const out = [40 * a + b];
  for (const n of rest) {
    const chunk = [n & 0x7f];
    for (let v = n >>> 7; v > 0; v >>>= 7) chunk.unshift(0x80 | (v & 0x7f));
    out.push(...chunk);
  }
  return tlv(0x06, Buffer.from(out));
}

const OID_CN = '2.5.4.3';
const OID_EXTENSION_REQUEST = '1.2.840.113549.1.9.14';
const OID_SUBJECT_ALT_NAME = '2.5.29.17';
const OID_ECDSA_SHA256 = '1.2.840.10045.4.3.2';

/**
 * PKCS#10 certificate request for `domains` (first one is the CN; all go in
 * subjectAltName, which is what CAs read), signed with `keyPem`. DER.
 */
export function createCsr(keyPem: string, domains: string[]): Buffer {
  if (!domains.length) throw new Error('A CSR needs at least one domain.');
  const key = crypto.createPrivateKey(keyPem);
  const spki = crypto.createPublicKey(key).export({ type: 'spki', format: 'der' }) as Buffer;
  const subject = seq(set(seq(oid(OID_CN), tlv(0x0c, Buffer.from(domains[0], 'utf8')))));
  const san = seq(...domains.map((d) => tlv(0x82, Buffer.from(d, 'ascii'))));
  const extensions = seq(seq(oid(OID_SUBJECT_ALT_NAME), tlv(0x04, san)));
  const attributes = tlv(0xa0, seq(oid(OID_EXTENSION_REQUEST), set(extensions)));
  const info = seq(tlv(0x02, Buffer.from([0])), subject, spki, attributes);
  const signature = crypto.sign('sha256', info, { key, dsaEncoding: 'der' });
  return seq(info, seq(oid(OID_ECDSA_SHA256)), tlv(0x03, Buffer.from([0]), signature));
}

// ─── Client ─────────────────────────────────────────────────────────────────

/** An RFC 7807 problem the CA answered (`type` like urn:ietf:params:acme:error:rateLimited). */
export class AcmeError extends Error {
  declare type: string;
  declare status: number;
  declare subproblems?: unknown[];
  constructor(problem: { type?: string; detail?: string; subproblems?: unknown[] }, status: number) {
    super(problem.detail || problem.type || `ACME request failed (${status})`);
    this.type = problem.type || 'about:blank';
    this.status = status;
    if (problem.subproblems) this.subproblems = problem.subproblems;
  }
}

interface Directory {
  newNonce: string;
  newAccount: string;
  newOrder: string;
  meta?: { termsOfService?: string };
}

export interface AcmeClientOptions {
  directoryUrl: string;
  /** Account key (PKCS#8 PEM); generateKeyPem() for a new account. */
  accountKeyPem: string;
  /** Account URL from a previous run (skips newAccount). */
  accountUrl?: string | null;
  /** Contact address the CA writes to about expiring certificates. */
  email?: string | null;
  /** How long to wait for the CA to validate / issue (default 2 min). */
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export interface IssueHooks {
  /** Make `http://<domain>/.well-known/acme-challenge/<token>` answer `keyAuthorization`. */
  publish(token: string, keyAuthorization: string): void | Promise<void>;
  /** Stop answering it. */
  unpublish(token: string): void | Promise<void>;
  log?(message: string): void;
}

export class AcmeClient {
  readonly directoryUrl: string;
  readonly accountKeyPem: string;
  accountUrl: string | null;
  readonly email: string | null;
  readonly timeoutMs: number;
  #fetch: typeof fetch;
  #key: crypto.KeyObject;
  #jwk: ReturnType<typeof publicJwk>;
  #directory: Directory | null = null;
  #nonce: string | null = null;

  constructor(options: AcmeClientOptions) {
    this.directoryUrl = options.directoryUrl;
    this.accountKeyPem = options.accountKeyPem;
    this.accountUrl = options.accountUrl || null;
    this.email = options.email || null;
    this.timeoutMs = options.timeoutMs ?? 120_000;
    this.#fetch = options.fetch || fetch;
    this.#key = crypto.createPrivateKey(options.accountKeyPem);
    this.#jwk = publicJwk(options.accountKeyPem);
  }

  /** The value the challenge URL must answer for `token`. */
  keyAuthorization(token: string) {
    return `${token}.${jwkThumbprint(this.#jwk)}`;
  }

  async directory(): Promise<Directory> {
    if (this.#directory) return this.#directory;
    const res = await this.#fetch(this.directoryUrl);
    if (!res.ok) throw new Error(`ACME directory ${this.directoryUrl} answered ${res.status}`);
    this.#directory = await res.json() as Directory;
    return this.#directory;
  }

  async #newNonce(): Promise<string> {
    const res = await this.#fetch((await this.directory()).newNonce, { method: 'HEAD' });
    const nonce = res.headers.get('replay-nonce');
    if (!nonce) throw new Error('The ACME server gave no nonce.');
    return nonce;
  }

  /**
   * Signed POST (payload) or POST-as-GET (payload null). Retries a rejected
   * nonce, which the CA may do at any time (RFC 8555 §6.5).
   */
  async #post(url: string, payload: unknown | null, { useJwk = false } = {}): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const nonce = this.#nonce || await this.#newNonce();
      this.#nonce = null;
      const header: Record<string, unknown> = { alg: 'ES256', nonce, url };
      if (useJwk || !this.accountUrl) header.jwk = this.#jwk;
      else header.kid = this.accountUrl;
      const protectedB64 = b64u(JSON.stringify(header));
      const payloadB64 = payload === null ? '' : b64u(JSON.stringify(payload));
      const signature = crypto.sign('sha256', Buffer.from(`${protectedB64}.${payloadB64}`), {
        key: this.#key,
        dsaEncoding: 'ieee-p1363',
      });
      const res = await this.#fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/jose+json' },
        body: JSON.stringify({ protected: protectedB64, payload: payloadB64, signature: b64u(signature) }),
      });
      this.#nonce = res.headers.get('replay-nonce');
      if (res.ok) return res;
      const problem = await res.json().catch(() => ({})) as { type?: string; detail?: string };
      if (problem.type === 'urn:ietf:params:acme:error:badNonce' && attempt < 3) continue;
      throw new AcmeError(problem, res.status);
    }
  }

  /** Create (or find, same key) the account. */
  async ensureAccount(): Promise<string> {
    if (this.accountUrl) return this.accountUrl;
    const dir = await this.directory();
    const res = await this.#post(dir.newAccount, {
      termsOfServiceAgreed: true,
      ...(this.email ? { contact: [`mailto:${this.email}`] } : {}),
    }, { useJwk: true });
    const url = res.headers.get('location');
    if (!url) throw new Error('The ACME server gave no account URL.');
    this.accountUrl = url;
    return url;
  }

  async #get<T = any>(url: string): Promise<{ body: T; res: Response }> {
    const res = await this.#post(url, null);
    return { body: await res.json() as T, res };
  }

  /** Re-read `url` until its status leaves `pending`/`processing`. */
  async #poll<T extends { status: string }>(url: string, what: string): Promise<T> {
    const deadline = Date.now() + this.timeoutMs;
    for (;;) {
      const { body, res } = await this.#get<T>(url);
      if (body.status !== 'pending' && body.status !== 'processing') return body;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for the ${what}.`);
      const retry = Number(res.headers.get('retry-after'));
      await sleep(Number.isFinite(retry) && retry > 0 ? Math.min(retry, 10) * 1000 : 1500);
    }
  }

  /**
   * Get a certificate for `domains` with `certKeyPem`. Returns the PEM chain
   * (leaf first) the CA issued.
   */
  async issue(domains: string[], certKeyPem: string, hooks: IssueHooks, attempt = 0): Promise<string> {
    const log = hooks.log || (() => {});
    await this.ensureAccount();
    const dir = await this.directory();

    const orderRes = await this.#post(dir.newOrder, {
      identifiers: domains.map((value) => ({ type: 'dns', value })),
    });
    const orderUrl = orderRes.headers.get('location');
    let order = await orderRes.json() as any;
    if (!orderUrl) throw new Error('The ACME server gave no order URL.');

    for (const authzUrl of order.authorizations as string[]) {
      const { body: authz } = await this.#get(authzUrl);
      if (authz.status === 'valid') continue;
      const challenge = (authz.challenges || []).find((c: any) => c.type === 'http-01');
      if (!challenge) throw new Error(`The CA offers no http-01 challenge for ${authz.identifier?.value}.`);
      const keyAuthorization = this.keyAuthorization(challenge.token);
      await hooks.publish(challenge.token, keyAuthorization);
      try {
        log(`validating ${authz.identifier?.value}`);
        await this.#post(challenge.url, {});
        const done = await this.#poll<any>(authzUrl, `validation of ${authz.identifier?.value}`);
        if (done.status !== 'valid') {
          const failed = (done.challenges || []).find((c: any) => c.type === 'http-01');
          throw new AcmeError(failed?.error || { detail: `Validation of ${authz.identifier?.value} ended ${done.status}.` }, 403);
        }
      } finally {
        await hooks.unpublish(challenge.token);
      }
    }

    order = await this.#poll<any>(orderUrl, 'order');
    // 'valid' already: another client (the other core during an overlap
    // reload) finalized this same order with ITS key — ours wouldn't match
    // the certificate, so start a fresh order instead of downloading it.
    const retry = (why: string) => {
      if (attempt >= 2) throw new Error(`The order was finalized by another client (${why}); try again later.`);
      return this.issue(domains, certKeyPem, hooks, attempt + 1);
    };
    if (order.status === 'valid') return retry('already valid');
    if (order.status !== 'ready') throw new AcmeError(order.error || { detail: `Order is ${order.status}.` }, 403);

    log('finalizing');
    try {
      await this.#post(order.finalize, { csr: b64u(createCsr(certKeyPem, domains)) });
    } catch (err) {
      // Finalized meanwhile by the other client: same as above.
      if (err instanceof AcmeError && err.type === 'urn:ietf:params:acme:error:orderNotReady') {
        return retry('not ready');
      }
      throw err;
    }
    order = await this.#poll<any>(orderUrl, 'certificate');
    if (order.status !== 'valid' || !order.certificate) {
      throw new AcmeError(order.error || { detail: `Order is ${order.status}.` }, 403);
    }

    const certRes = await this.#post(order.certificate, null);
    return await certRes.text();
  }
}
