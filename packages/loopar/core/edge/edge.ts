'use strict';

/**
 * Edge — Loopar's front door: the core itself listens on :80 (and :443 with
 * HTTPS on), gets a certificate for every public domain of its tenants and
 * websites from an ACME CA (Let's Encrypt by default), renews them, and
 * hands each request to the same handler as the core port.
 *
 *   :80   /.well-known/acme-challenge/*  → the CA's http-01 check
 *         /.well-known/loopar-edge       → "loopar" (the TUI's probe)
 *         a domain with a certificate     → 308 to https
 *         anything else                   → served over plain http
 *   :443  TLS with one certificate per domain (SNI), from certs/live/*;
 *         HTTP/2 and HTTP/1.1 on the same port (WebSockets use HTTP/1.1)
 *
 * On both: a tenant's redirects (`redirects` in its config) answer first, and
 * a host that is no tenant's gets a 404 page.
 *
 * Nothing global to break: the domains come from the tenant catalog
 * (routingTable), each domain fails or succeeds on its own, and a
 * certificate is only replaced by a newer valid one — a failed renewal keeps
 * serving the old certificate and retries with backoff.
 *
 * Configured by `edge` in config/core.json (see edgeConfig); the machine is
 * prepared for it by bin/edge-setup.ts.
 */

import crypto from 'node:crypto';
import { AcmeClient, generateKeyPem } from './acme.ts';
import { CertStore, isSafeDomain, type StoredCert } from './cert-store.ts';

type BunServer = ReturnType<typeof Bun.serve>;
type Handler = (request: Request, server: BunServer) => Response | Promise<Response>;

export interface EdgeRedirect { host: string; path: string; to: string }

export interface EdgeConfig {
  /** ACME directory (Let's Encrypt production, staging, or another CA). */
  directoryUrl: string;
  /** Contact for the CA's expiry notices. */
  email: string | null;
  httpPort: number;
  httpsPort: number;
  /** Bind address for :80/:443 (undefined: every interface). */
  hostname?: string;
  /** Renew when this many days are left (or a third of the lifetime, if less). */
  renewBeforeDays: number;
  /** Check a domain reaches this server before asking the CA (saves its rate limits). */
  preflight: boolean;
  /** Send http to https for domains that have a certificate. */
  redirectHttp: boolean;
  /** Get certificates and serve :443 (off: :80 only, no ACME). */
  https: boolean;
}

export interface EdgeOptions {
  config: EdgeConfig;
  /** The core's request handler. */
  handler: Handler;
  /** Domains and redirects to serve (tenant-builder routingTable). */
  routes: () => { domains: string[]; redirects: EdgeRedirect[] };
  /** Does this Host belong to a tenant? (null: any host in `routes` is). */
  isKnownHost?: (host: string) => boolean;
  /** Extra Bun.serve options for both ports (websocket, idleTimeout…). */
  serveOptions?: Record<string, unknown>;
  store?: CertStore;
  /**
   * Issue and renew certificates here (default true). Several cores serve the
   * edge ports (reusePort): only the primary talks to the CA; the others serve
   * what it stored, read again on sync() (challenges are on disk too).
   */
  manageCertificates?: boolean;
  /** After a renewal pass changed the certificates served (the primary tells the other cores). */
  onCertificates?: () => void;
  fetch?: typeof fetch;
  log?: (message: string) => void;
  warn?: (message: string) => void;
}

export interface EdgeDomainStatus {
  domain: string;
  served: boolean;
  notAfter: string | null;
  daysLeft: number | null;
  issuer: string | null;
  lastError: string | null;
  nextAttempt: string | null;
}

const DAY = 86_400_000;
const SYNC_EVERY = 60_000;            // routes re-read (cheap: catalog files)
const RENEW_CHECK_EVERY = 6 * 3_600_000;
const CHALLENGE_PATH = '/.well-known/acme-challenge/';
/** Answers "loopar" on :80, so other processes (the TUI) can tell the edge is up. */
export const EDGE_PROBE_PATH = '/.well-known/loopar-edge';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** A domain a public CA can issue for: not localhost, not an IP, a valid name. */
export function isPublicDomain(domain: string) {
  const d = String(domain || '').toLowerCase();
  return isSafeDomain(d) && !IPV4.test(d) && d !== 'localhost' && !d.endsWith('.localhost')
    && !d.endsWith('.local') && !d.endsWith('.test') && !d.endsWith('.internal');
}

/** Host header without port, lowercased. */
export function hostOf(request: Request) {
  const host = request.headers.get('host') || new URL(request.url).host;
  return (host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0]).toLowerCase();
}

/** Redirect path matcher: exact, or `*` as a wildcard. */
export function pathMatches(pattern: string, pathname: string) {
  if (!pattern.includes('*')) return pattern === pathname;
  const rx = new RegExp(`^${pattern.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
  return rx.test(pathname);
}

const NO_SITE_HTML =
  `<!doctype html><html><head><meta charset="utf-8">` +
  `<meta name="viewport" content="width=device-width,initial-scale=1">` +
  `<title>No workspace here</title></head>` +
  `<body style="display:flex;justify-content:center;align-items:center;` +
  `height:100vh;margin:0;flex-direction:column;background:#0b0b0f;color:#95b3d6;` +
  `font-family:ui-sans-serif,system-ui;text-align:center;padding:0 16px">` +
  `<h1 style="font-size:48px;margin:0">No workspace here</h1>` +
  `<p style="font-size:18px;opacity:.8">There is no site at this address.</p>` +
  `<hr style="width:40%;opacity:.2;margin:20px 0"/>` +
  `<span style="opacity:.6">Loopar</span></body></html>`;

const noSite = () => new Response(NO_SITE_HTML, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });

export class Edge {
  readonly config: EdgeConfig;
  readonly store: CertStore;
  #opts: EdgeOptions;
  #http: BunServer | null = null;
  #https: BunServer | null = null;
  #tlsFingerprint = '';
  /** The tls list :443 runs with. */
  #tls: Array<{ serverName: string; cert: string; key: string }> | null = null;
  #stopped = false;
  /** Domain → certificate being served. */
  #certs = new Map<string, StoredCert>();
  /** http-01 token → key authorization. */
  #challenges = new Map<string, string>();
  #domains: string[] = [];
  #redirects: EdgeRedirect[] = [];
  #timers: ReturnType<typeof setInterval>[] = [];
  #manage = true;
  #onCertificates?: () => void;
  #renewing: Promise<void> | null = null;
  #renewAgain = false;
  #acme: AcmeClient | null = null;
  #log: (m: string) => void;
  #warn: (m: string) => void;

  constructor(opts: EdgeOptions) {
    this.#opts = opts;
    this.config = opts.config;
    this.store = opts.store || new CertStore();
    this.#manage = opts.manageCertificates !== false;
    this.#onCertificates = opts.onCertificates;
    this.#log = opts.log || ((m) => console.log(`🔒 edge: ${m}`));
    this.#warn = opts.warn || ((m) => console.warn(`⚠️  edge: ${m}`));
  }

  get httpServer() { return this.#http; }
  get httpsServer() { return this.#https; }

  /** Bind :80, serve the stored certificates on :443, start issuing what is missing. */
  async start() {
    this.#http = this.#listen(this.config.httpPort, (req, srv) => this.#serveHttp(req, srv));
    this.#log(`http on :${this.config.httpPort}`);
    this.#readRoutes();
    this.#loadCerts();
    this.#applyTls();
    this.#timers.push(setInterval(() => this.sync(), SYNC_EVERY));
    if (this.config.https && this.#manage) this.#timers.push(setInterval(() => this.renew(), RENEW_CHECK_EVERY));
    for (const t of this.#timers) (t as any).unref?.();
    this.renew();
  }

  /** Refuse new connections on both ports; resolves once the requests in flight end. */
  async drain() {
    this.#halt();
    await Promise.allSettled([this.#http?.stop(), this.#https?.stop()]);
  }

  #halt() {
    this.#stopped = true;
    for (const t of this.#timers) clearInterval(t);
    this.#timers = [];
  }

  async stop() {
    this.#halt();
    this.#http?.stop(true);
    this.#https?.stop(true);
    this.#http = this.#https = null;
    await this.#renewing?.catch(() => {});
  }

  /** Re-read the tenant catalog: new domains get a certificate, removed ones stop being served. */
  sync() {
    const before = this.#domains.join(',');
    this.#readRoutes();
    this.#loadCerts();
    this.#applyTls();
    if (!this.#manage) return;
    const changed = before !== this.#domains.join(',');
    const forced = this.#domains.some((d) => this.store.state(d).forceRenew);
    if (changed || forced) this.renew();
  }

  /** Status of every public domain, for the CLI/TUI. */
  status(now = Date.now()): EdgeDomainStatus[] {
    return this.#domains.map((domain) => domainStatus(this.store, domain, this.#certs.has(domain), now));
  }

  // ─── Serving ──────────────────────────────────────────────────────────────

  #listen(port: number, fetch: Handler, tls?: unknown) {
    try {
      return Bun.serve({
        idleTimeout: 60,
        maxRequestBodySize: 100 * 1024 * 1024,
        ...this.#opts.serveOptions,
        port,
        hostname: this.config.hostname,
        // Linux: the supervisor's overlap reload and the certificate swap
        // bind a second listener beside this one.
        reusePort: process.platform === 'linux',
        // HTTP/2: a page's many chunks share one connection instead of queueing
        // six at a time. Browsers open WebSockets over HTTP/1.1 beside it.
        ...(tls ? { tls, http2: true } : {}),
        fetch,
      } as any);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EACCES') {
        throw new Error(`No permission to listen on :${port}. Restart the core with \`bun loopar restart\` ` +
          `(it grants Bun the low ports through sudo), or once by hand: ` +
          `sudo setcap cap_net_bind_service=+ep "$(readlink -f "$(which bun)")"`);
      }
      if (code === 'EADDRINUSE') {
        throw new Error(`Port ${port} is in use by another program (a web server left from before?). ` +
          `Find it: sudo lsof -nP -iTCP:${port} -sTCP:LISTEN`);
      }
      throw err;
    }
  }

  #serveHttp(request: Request, server: BunServer) {
    const url = new URL(request.url);
    if (url.pathname === EDGE_PROBE_PATH) return new Response('loopar', { headers: { 'content-type': 'text/plain' } });
    if (url.pathname.startsWith(CHALLENGE_PATH)) {
      const token = url.pathname.slice(CHALLENGE_PATH.length);
      const value = this.#challenges.get(token) ?? this.store.getChallenge(token);
      return value
        ? new Response(value, { headers: { 'content-type': 'text/plain' } })
        : new Response('Not found', { status: 404 });
    }
    const host = hostOf(request);
    const redirect = this.#redirectFor(host, url);
    if (redirect) return redirect;
    if (this.config.redirectHttp && this.#certs.has(host)) {
      return new Response(null, { status: 308, headers: { location: `https://${host}${this.config.httpsPort === 443 ? '' : `:${this.config.httpsPort}`}${url.pathname}${url.search}` } });
    }
    return this.#forward(request, server, host);
  }

  #serveHttps(request: Request, server: BunServer) {
    const host = hostOf(request);
    const redirect = this.#redirectFor(host, new URL(request.url));
    if (redirect) return redirect;
    return this.#forward(request, server, host);
  }

  #forward(request: Request, server: BunServer, host: string) {
    const known = this.#opts.isKnownHost ? this.#opts.isKnownHost(host) : this.#domains.includes(host);
    if (!known) return noSite();
    return this.#opts.handler(request, server);
  }

  #redirectFor(host: string, url: URL) {
    const rule = this.#redirects.find((r) => r.host === host && pathMatches(r.path, url.pathname));
    if (!rule) return null;
    return new Response(null, { status: 308, headers: { location: `${rule.to.replace(/\/$/, '')}${url.pathname}${url.search}` } });
  }

  #readRoutes() {
    try {
      const { domains, redirects } = this.#opts.routes();
      this.#domains = [...new Set(domains.map((d) => String(d).toLowerCase()).filter(isPublicDomain))].sort();
      this.#redirects = (redirects || []).filter((r) => r?.host && r?.path && r?.to)
        .map((r) => ({ ...r, host: r.host.toLowerCase() }));
    } catch (err) {
      this.#warn(`could not read the tenant catalog: ${(err as Error).message}`);
    }
  }

  /** Serve the stored certificate of every routed domain that has a current one. */
  #loadCerts() {
    const next = new Map<string, StoredCert>();
    if (!this.config.https) { this.#certs = next; return; }
    for (const domain of this.#domains) {
      const cert = this.store.read(domain);
      if (cert && cert.notAfter.getTime() > Date.now()) next.set(domain, cert);
    }
    this.#certs = next;
  }

  /**
   * (Re)start :443 when the set of certificates changed. The new listener
   * binds before the old one stops (Linux, reusePort): in-flight requests
   * finish on the old one, new connections get the new certificates.
   */
  #applyTls() {
    const certs = [...this.#certs.values()];
    const fingerprint = certs.map((c) => `${c.domain}:${c.notAfter.getTime()}:${hash(c.certPem)}`).join('|');
    if (fingerprint === this.#tlsFingerprint && (certs.length ? this.#https : !this.#https)) return;

    const old = this.#https;
    if (!certs.length) {
      old?.stop();
      this.#https = null;
      this.#tlsFingerprint = fingerprint;
      return;
    }
    const tls = certs.map((c) => ({ serverName: c.domain, cert: c.certPem, key: c.keyPem }));
    const fetch: Handler = (req, srv) => this.#serveHttps(req, srv);
    const overlap = process.platform === 'linux';
    const previous = this.#tls;
    try {
      if (old && !overlap) old.stop();
      this.#https = this.#listen(this.config.httpsPort, fetch, tls);
      if (old && overlap) old.stop();
      this.#tls = tls;
      this.#tlsFingerprint = fingerprint;
      this.#log(`https on :${this.config.httpsPort} — ${certs.map((c) => c.domain).join(', ')}`);
    } catch (err) {
      // Linux: the old listener never stopped. Elsewhere: bring it back.
      if (old && !overlap) {
        try { this.#https = previous ? this.#listen(this.config.httpsPort, fetch, previous) : null; } catch { this.#https = null; }
      }
      this.#warn(`https not (re)started: ${(err as Error).message}`);
    }
  }

  // ─── Certificates ─────────────────────────────────────────────────────────

  /** Issue or renew what is due, one domain at a time. Re-entrant: queues one more pass. */
  renew(): Promise<void> {
    if (!this.config.https || !this.#manage) return Promise.resolve();
    if (this.#renewing) {
      this.#renewAgain = true;
      return this.#renewing;
    }
    const served = this.#tlsFingerprint;
    this.#renewing = (async () => {
      do {
        this.#renewAgain = false;
        for (const domain of [...this.#domains]) {
          if (this.#stopped) return;
          if (this.#isDue(domain)) await this.#issue(domain);
        }
      } while (this.#renewAgain);
      if (this.#tlsFingerprint !== served) this.#onCertificates?.();
    })().finally(() => { this.#renewing = null; });
    return this.#renewing;
  }

  #isDue(domain: string, now = Date.now()) {
    const state = this.store.state(domain);
    if (state.forceRenew) return true;
    if (state.nextAttempt && Date.parse(state.nextAttempt) > now) return false;
    const cert = this.store.read(domain);
    if (!cert) return true;
    if (state.issuer && state.issuer !== this.config.directoryUrl) return true; // staging → production
    const lifetime = cert.notAfter.getTime() - cert.notBefore.getTime();
    const threshold = Math.min(this.config.renewBeforeDays * DAY, lifetime / 3);
    return cert.notAfter.getTime() - now < threshold;
  }

  async #issue(domain: string) {
    const started = Date.now();
    try {
      if (this.config.preflight) await this.#preflight(domain);
      const acme = await this.#client();
      this.#log(`requesting a certificate for ${domain}`);
      const keyPem = generateKeyPem();
      const certPem = await acme.issue([domain], keyPem, {
        publish: (token, value) => { this.#challenges.set(token, value); this.store.putChallenge(token, value); },
        unpublish: (token) => { this.#challenges.delete(token); this.store.dropChallenge(token); },
      });
      const cert = this.store.write(domain, keyPem, certPem, this.config.directoryUrl);
      this.store.setState(domain, { lastAttempt: new Date(started).toISOString() });
      if (this.#domains.includes(domain)) this.#certs.set(domain, cert);
      this.#applyTls();
      this.#log(`certificate for ${domain} valid until ${cert.notAfter.toISOString().slice(0, 10)}`);
    } catch (err) {
      const message = (err as Error).message || String(err);
      const state = this.store.recordFailure(domain, message);
      this.store.setState(domain, { forceRenew: false });
      this.#warn(`${domain}: ${message} — next try ${state.nextAttempt}`);
    }
  }

  /**
   * Before spending an attempt at the CA (failed validations count against
   * its rate limits), check `http://<domain>/` reaches this very server.
   */
  async #preflight(domain: string) {
    const token = `loopar-preflight-${crypto.randomBytes(12).toString('base64url')}`;
    const value = crypto.randomBytes(24).toString('base64url');
    // On disk too: during an overlap reload the other core may answer.
    this.#challenges.set(token, value);
    this.store.putChallenge(token, value);
    try {
      const port = this.config.httpPort === 80 ? '' : `:${this.config.httpPort}`;
      const res = await (this.#opts.fetch || fetch)(`http://${domain}${port}${CHALLENGE_PATH}${token}`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      }).catch((err: Error) => { throw new Error(`${domain} does not reach this server (${err.message}). Check its DNS points here.`); });
      const body = await res.text();
      if (res.status !== 200 || body.trim() !== value) {
        throw new Error(`${domain} does not reach this server over http (got ${res.status}). ` +
          `Check its DNS points here and port 80 is open (a CDN proxy must pass /.well-known/acme-challenge/ over http).`);
      }
    } finally {
      this.#challenges.delete(token);
      this.store.dropChallenge(token);
    }
  }

  async #client() {
    if (this.#acme) return this.#acme;
    const { directoryUrl, email } = this.config;
    let account = this.store.account(directoryUrl);
    if (!account) {
      account = { directoryUrl, keyPem: generateKeyPem(), url: null, email };
      this.store.saveAccount(account);
    }
    const client = new AcmeClient({
      directoryUrl,
      accountKeyPem: account.keyPem,
      accountUrl: account.email === email ? account.url : null,
      email,
      fetch: this.#opts.fetch,
    });
    const url = await client.ensureAccount();
    if (url !== account.url || account.email !== email) this.store.saveAccount({ ...account, url, email });
    this.#acme = client;
    return client;
  }
}

const hash = (s: string) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

/** One domain's status read from the store (also used by the CLI, outside the core). */
export function domainStatus(store: CertStore, domain: string, served: boolean, now = Date.now()): EdgeDomainStatus {
  const cert = store.read(domain);
  const state = store.state(domain);
  return {
    domain,
    served,
    notAfter: cert ? cert.notAfter.toISOString() : null,
    daysLeft: cert ? Math.floor((cert.notAfter.getTime() - now) / DAY) : null,
    issuer: cert ? cert.issuerName : null,
    lastError: state.lastError || null,
    nextAttempt: state.nextAttempt || null,
  };
}

/** The core's edge, when config/core.json turns it on (see server.ts). */
export let edge: Edge | null = null;

export async function startEdge(opts: EdgeOptions) {
  if (edge) return edge;
  const e = new Edge(opts);
  await e.start();
  edge = e;
  return e;
}
