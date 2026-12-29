'use strict';

import { loopar, getOrCreateTenantInstance, getTenantInstance } from "../loopar.ts";
import Router from "./router/router.ts";
import path from "pathe";
import tenantContextMiddleware from "./tenant-context.ts"
import { HttpApp } from "./http/app.ts";
import { HttpRequest } from "./http/request.ts";
import { HttpResponse } from "./http/response.ts";
import { bodyParser } from "./http/body.ts";
import { serveStatic } from "./http/static.ts";
import { requestContext } from './router/request-context.ts';
import { tenantRegistry } from './tenant-registry.ts';
import { shouldServeProduction } from './runtime-mode.ts';
import { Server as SocketEngine } from "@socket.io/bun-engine";
import { RealtimeManager } from "../realtime/RealtimeManager.ts";
import { kioskManifest, KIOSK_SHARE_SW, KIOSK_SW_PATH, SHARE_PREFIX } from "../global/kiosk-manifest.ts";
import { robotsTxt, sitemapXml } from "../global/seo.ts";
import { installAssetsVersion } from "./assets-version.ts";
import { buildIdMiddleware, buildEndpoint, previousAssetsMiddleware, isBuildAsset, IMMUTABLE_CACHE } from "./build-info.ts";
import { debugCollector } from "../debug/collector.ts";
import { isRestoring, maintenanceReason, unplugTenant } from "../backup/core-ops.ts";
import { installBackupIpc } from "../backup/ipc.ts";
import { installHealthIpc } from "./health-ipc.ts";
import { installTestIpc } from "../debug/test-ipc.ts";
import { installBuilderIpc } from "./builder-ipc.ts";
import { PermissionManager } from "../auth/PermissionManager.ts";
import { isSignedIn } from "../auth/sign-ins.ts";
import { broadcast, clustered, isPrimaryCore, onCluster } from "../cluster/cluster.ts";
import type { ViteDevServer } from "vite";
import type { Loopar } from "../loopar.ts";

/** Why a request for a tenant can't be served (thrown by the tenant resolution, answered with a 503 page). */
/** A tenant's instance, stamped with the restore it was built from (see #resolveRequestTenant). */
type PluggedTenant = Loopar & { __restoredAt?: string | null };

type TenantUnavailable = Error & { suspendedTenant?: string; restoringTenant?: string; maintenanceReason?: string };

/** What a tenant closed for maintenance answers (see backup/core-ops.ts). */
const MAINTENANCE_NOTICES: Record<string, { code: string; title: string; heading: string; message: string }> = {
  restore: {
    code: 'RESTORING', title: 'Restoring backup', heading: 'Restoring a backup…',
    message: 'A backup is being restored on this site. Try again in a moment.',
  },
  migrate: {
    code: 'MAINTENANCE', title: 'Maintenance', heading: 'Moving to a new database…',
    message: 'This site is moving to a new database. Try again in a moment.',
  },
  clear: {
    code: 'MAINTENANCE', title: 'Maintenance', heading: 'Clearing data…',
    message: 'This site is clearing its data. Try again in a moment.',
  },
};

// The request pipeline. Only loopback hops (a local proxy → core) may set
// X-Forwarded-For/Proto/Host: see HttpRequest.
const server = new HttpApp();

/** Bodies the pipeline reads (core/server/http/body.ts). */
const BODY_LIMITS = {
  body: 50 * 1024 * 1024,       // JSON / urlencoded
  // One upload must never exhaust the process that serves every tenant.
  fileSize: 50 * 1024 * 1024,   // per file
  files: 20,                    // per request
  fieldSize: 10 * 1024 * 1024,  // per non-file field
};

/** Marks a request Vite's middlewares didn't answer (development, see #viteResponse). */
const VITE_PASS = 'x-loopar-vite-pass';

/** Vite's HMR socket (development): next to the core's own port. */
const hmrPort = () => Number(process.env.PORT) + 1;

/** Precompressed variants of build files, best first, with their Content-Encoding. */
const ENCODED_VARIANTS = [['zstd', '.zst'], ['br', '.br'], ['gzip', '.gz']] as const;
type BuildFile = { path: string; type: string; variants: Array<{ encoding: string; path: string }> };
/** url path → the build file on disk and its variants (null: not a build file). */
const buildFiles = new Map<string, BuildFile | null>();

/**
 * The build's own files (dist/client), served by Bun straight from disk —
 * precompressed variant first — before the pipeline. Anything else (tenant
 * files, a chunk of a previous release) returns null: the pipeline has it.
 */
async function buildFileResponse(request: Request, pathname: string): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (!pathname.startsWith('/assets/') || pathname.startsWith('/assets/public/')) return null;

  let entry = buildFiles.get(pathname);
  if (entry === undefined) {
    const distClient = path.join(loopar.pathRoot, 'dist/client');
    const filePath = path.join(distClient, decodeURIComponent(pathname));
    entry = null;
    if (filePath.startsWith(distClient + '/') && await Bun.file(filePath).exists()) {
      const variants = [];
      for (const [encoding, ext] of ENCODED_VARIANTS) {
        if (await Bun.file(filePath + ext).exists()) variants.push({ encoding, path: filePath + ext });
      }
      entry = { path: filePath, type: Bun.file(filePath).type, variants };
    }
    buildFiles.set(pathname, entry);
  }
  if (!entry) return null;

  const accepts = request.headers.get('accept-encoding') || '';
  const variant = entry.variants.find((v) => accepts.includes(v.encoding));
  const headers: Record<string, string> = { 'content-type': entry.type, vary: 'Accept-Encoding', 'x-content-type-options': 'nosniff' };
  if (variant) headers['content-encoding'] = variant.encoding;
  if (isBuildAsset(pathname)) headers['cache-control'] = IMMUTABLE_CACHE;
  return new Response(Bun.file(variant ? variant.path : entry.path), { headers });
}

export class Server extends Router {
  /** The core's HTTP server (Bun.serve). */
  declare httpServer: ReturnType<typeof Bun.serve> | null;
  /** Socket.IO's engine on Bun's native WebSockets. */
  declare socketEngine: SocketEngine;
  /** Vite in middleware mode (development only). */
  declare vite: ViteDevServer;
  server = server;
  url = null;
  // NODE_ENV says production; we only SERVE the prebuilt dist when it also
  // exists (else fall back to Vite, never blank pages) → shouldServeProduction().
  isProduction = process.env.NODE_ENV == 'production';
  get serveProduction() { return shouldServeProduction(); }
  uploadPath = "uploads";

  constructor() { super() }

  async initialize() {
    const requestedPort = parseInt(process.env.PORT, 10);
    if (Number.isNaN(requestedPort)) {
      throw new Error(`Invalid PORT env: "${process.env.PORT}"`);
    }

    this.httpServer = null;
    this.#installSecurityHeaders();
    // Build identity: X-Loopar-Build on every response + a tenant-less probe,
    // so open tabs detect a newer deploy (see build-info.ts / version-watch).
    this.server.use(buildIdMiddleware);
    this.server.get('/__loopar/build', buildEndpoint);
    this.#installTenantResolution();
    // Debugger: one entry per request, inside the tenant's ALS store (no-op when off).
    this.server.use(debugCollector.middleware());

    if (!this.serveProduction) {
      // Loaded only in dev: production never touches Vite, and code that
      // imports `loopar` without serving (tests, CLI scripts) doesn't need it.
      // Its middlewares answer before the pipeline (see #viteResponse).
      const { createServer: createViteServer } = await import('vite');
      this.vite = await createViteServer({
        server: {
          middlewareMode: true,
          // HMR on its own port: there is no node:http server to share.
          ws: { port: hmrPort() },
        },
        appType: 'custom'
      });
    }

    await this.#exposePublicDirectories();
    this.#initializeSession();
    this.route();
    this.#start();
  }

  #warnedHosts = new Set();

  async #resolveRequestTenant(req) {
    const byHost = tenantRegistry.resolveHost(req.headers?.host);

    if (!byHost) {
      if (req.headers?.host && !this.#warnedHosts.has(req.headers.host)) {
        this.#warnedHosts.add(req.headers.host);
        console.warn(
          `[tenant] Host "${req.headers.host}" matches no tenant — ` +
          `turn a tenant On whose DOMAIN covers it.`
        );
      }
      return null;
    }

    if (byHost.suspended) {
      const e: TenantUnavailable = new Error('suspended');
      e.suspendedTenant = byHost.name;
      throw e;
    }

    // A backup is being restored over this tenant: nothing may touch it.
    if (isRestoring(byHost.name)) {
      const e: TenantUnavailable = new Error('restoring');
      e.restoringTenant = byHost.name;
      e.maintenanceReason = maintenanceReason(byHost.name);
      throw e;
    }

    // Restored from the terminal while this core held the old instance:
    // drop it so the tenant initializes on the restored data.
    const loaded: PluggedTenant | null = getTenantInstance(byHost.name);
    if (loaded && (loaded.__restoredAt ?? null) !== (byHost.restoredAt ?? null)) {
      await unplugTenant(byHost.name);
    }

    const inst: PluggedTenant = await getOrCreateTenantInstance(byHost.name, { appsBasePath: loopar.appsBasePath });
    if (inst && inst.__restoredAt === undefined) inst.__restoredAt = byHost.restoredAt ?? null;
    return byHost;
  }

  #suspendedPage(name) {
    return `<!doctype html><html><head><meta charset="utf-8">` +
      `<title>Workspace suspended</title></head>` +
      `<body style="display:flex;justify-content:center;align-items:center;` +
      `height:100vh;margin:0;flex-direction:column;background:#0b0b0f;color:#95b3d6;` +
      `font-family:ui-sans-serif,system-ui">` +
      `<h1 style="font-size:64px;margin:0">Suspended</h1>` +
      `<p style="font-size:18px;opacity:.8">This workspace is temporarily unavailable.</p>` +
      `<hr style="width:40%;opacity:.2;margin:20px 0"/>` +
      `<span style="opacity:.6">Loopar</span></body></html>`;
  }

  #restoringPage(notice = MAINTENANCE_NOTICES.restore) {
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="5">` +
      `<title>${notice.title}</title></head>` +
      `<body style="display:flex;justify-content:center;align-items:center;` +
      `height:100vh;margin:0;flex-direction:column;background:#0b0b0f;color:#95b3d6;` +
      `font-family:ui-sans-serif,system-ui">` +
      `<h1 style="font-size:40px;margin:0">${notice.heading}</h1>` +
      `<p style="font-size:16px;opacity:.8">This site will be back in a moment. The page reloads by itself.</p>` +
      `<hr style="width:40%;opacity:.2;margin:20px 0"/>` +
      `<span style="opacity:.6">Loopar</span></body></html>`;
  }

  /**
   * Baseline security headers on every response. Set as the very first
   * middleware so they also ride error pages, asset 404s and the suspended
   * page. HSTS is only emitted over real HTTPS (req.secure: the edge's TLS
   * or a loopback proxy's X-Forwarded-Proto) so plain-HTTP-by-IP access isn't locked out.
   *
   * CSP here is intentionally minimal (frame-ancestors / object-src /
   * base-uri): it hardens clickjacking and base-tag injection without a
   * script-src that would break Vite dev and inline SSR. A full script-src
   * policy with nonces is a follow-up. Inline-executable uploads (SVG/HTML)
   * are blocked at upload time instead (upload-guard.js).
   */
  #installSecurityHeaders() {
    this.server.use((req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('Content-Security-Policy', "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
      if (req.secure) {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      }
      next();
    });
  }

  #installTenantResolution() {
    server.use(async (req, res, next) => {
      try {
        const tenant = await this.#resolveRequestTenant(req);
        requestContext.run({ req, res, tenant }, next);
      } catch (err) {
        if (err?.restoringTenant) {
          if (!res.headersSent) {
            res.status(503).set('Retry-After', '5');
            const notice = MAINTENANCE_NOTICES[err.maintenanceReason] || MAINTENANCE_NOTICES.restore;
            if (req.method === 'POST' || /^\/api\//.test(req.path) || req.xhr) {
              res.json({ status: 503, success: false, code: notice.code, title: notice.title, message: notice.message, retryable: true });
            } else {
              res.set('Content-Type', 'text/html').send(this.#restoringPage(notice));
            }
          }
          return;
        }
        if (err?.suspendedTenant) {
          if (!res.headersSent) {
            res.status(503)
              .set('Content-Type', 'text/html')
              .set('Retry-After', '3600')
              .send(this.#suspendedPage(err.suspendedTenant));
          }
          return;
        }
        console.error(
          `[tenant] initialization failed for host "${req.headers?.host}": ${err?.message || err}`
        );
        if (!res.headersSent) {
          res.status(503).json({ error: 'Tenant initialization failed, try again shortly' });
        }
      }
    });
  }

  #initializeSession() {
    // JSON (application/*+json too, raw bytes kept for webhook signatures),
    // forms and multipart uploads.
    server.use(bodyParser(BODY_LIMITS));
    server.use(tenantContextMiddleware);
  }

  async #exposePublicDirectories() {
    // Stamp carried by public file URLs (?v=…), see global/assets-version.ts.
    installAssetsVersion();

    // Per-request theme (the host's web app theme, or the tenant's). First,
    // so a static theme.css in dist/ or any public root can never shadow it.
    // The URL carries ?v=<mtime>, so it can be cached hard.
    server.get("/assets/public/theme.css", (req, res, next) => {
      if (!loopar.requestTenantId) return next();
      const cache = req.query?.v ? { maxAge: '1y', immutable: true } : { maxAge: 0 };
      res.sendFile(loopar.themeCssPath(), cache, (err) => {
        if (err) next();
      });
    });

    // Manifest of the kiosk workspace's pages (installable as apps), per web app.
    server.get("/assets/public/kiosk.webmanifest", (req, res, next) => {
      if (!loopar.requestTenantId) return next();
      res.type("application/manifest+json").set("Cache-Control", "no-cache")
        .send(JSON.stringify(kioskManifest(String(req.query?.page || ""))));
    });

    // Kiosk service worker (receives files from the phone's Share menu for
    // pages with `share_accept`): served from /kiosk/ so its scope is the kiosk.
    server.get(KIOSK_SW_PATH, (req, res, next) => {
      if (!loopar.requestTenantId) return next();
      res.type("application/javascript").set("Cache-Control", "no-cache").set("Service-Worker-Allowed", "/kiosk/").send(KIOSK_SHARE_SW);
    });
    // A share that reached the server (the service worker was not installed
    // yet): the files can't be kept, so the page opens and asks for them again.
    server.use(SHARE_PREFIX, (req, res, next) => {
      if (req.method !== "POST" || !loopar.requestTenantId) return next();
      const path = String(req.originalUrl || "").split("?")[0];
      const link = path.slice(SHARE_PREFIX.length).replace(/[^A-Za-z0-9_\-/]/g, "");
      res.redirect(303, `/kiosk/${link}?share=missed`);
    });

    // robots.txt and sitemap.xml of the request's website, generated from its
    // menu and published collection records (see global/seo.ts).
    const hasWebsite = () => loopar.requestTenantId && loopar.__installed__ && loopar.webApp?.name;
    server.get("/robots.txt", (req, res, next) => {
      if (!hasWebsite()) return next();
      res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(robotsTxt(req));
    });
    server.get("/sitemap.xml", async (req, res, next) => {
      if (!hasWebsite()) return next();
      try {
        res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(await sitemapXml(req));
      } catch (err) {
        next(err);
      }
    });

    if (this.serveProduction) {
      // Build files with no precompressed variant (under the plugin's size
      // threshold) land here: same forever-cache as the ones buildFileResponse serves.
      const distClient = path.join(loopar.pathRoot, 'dist/client');
      server.use(serveStatic(distClient, {
        setHeaders: (res, filePath) => {
          const urlPath = '/' + path.relative(distClient, filePath).split(path.sep).join('/');
          if (isBuildAsset(urlPath)) res.setHeader('Cache-Control', IMMUTABLE_CACHE);
        },
      }));
      // A tab still on the previous bundle may lazy-load a chunk the new dist
      // no longer has: serve it from the releases kept on disk.
      server.use(previousAssetsMiddleware());
    }

    // Tenant-aware static assets: handlers built from the active tenant's roots
    // (resolved per request via the `loopar` proxy). The roots include one
    // folder per installed app, so the cache key carries the installed-app set:
    // installing/uninstalling an app yields a new key instead of serving a
    // stale chain until the next restart.
    const assetChains = new Map();
    server.use("/assets/public", (req, res, next) => {
      const tenantId = loopar.requestTenantId;
      if (!tenantId) return next();

      const apps = loopar.__installed__ ? Object.keys(loopar.installedApps || {}).sort().join(",") : "";
      const key = `${tenantId}|${apps}`;

      let chain = assetChains.get(key);
      if (!chain) {
        for (const k of assetChains.keys()) if (k.startsWith(`${tenantId}|`)) assetChains.delete(k);
        // Two handlers per root: a URL carrying the files' stamp (?v=…) names
        // one content for good; a bare URL is revalidated on every use.
        chain = loopar.getAssetRoots("public").map((root) => ({
          plain: serveStatic(root),
          versioned: serveStatic(root, { maxAge: '1y', immutable: true }),
        }));
        assetChains.set(key, chain);
      }

      const kind = req.query?.v ? 'versioned' : 'plain';
      let i = 0;
      const advance = (err?: unknown) => {

        if (err) return next(err);
        if (i >= chain.length) return next();
        chain[i++][kind](req, res, advance);
      };
      advance();
    });

  }

  #start() {
    const port = process.env.PORT;
    const installMessage = loopar.tenantId
      ? (loopar.__installed__ ? '' : '\n\nContinue in your browser to complete the installation')
      : '';

    this.socketEngine = new SocketEngine({
      path: "/ws/socket.io/",
      cors: { origin: process.env.SOCKET_CORS_ORIGIN || "*", credentials: true },
      // Several cores: long-polling needs every request of a session on the
      // same core, which a shared port can't promise. WebSocket only (the
      // client tries it first); a polling attempt is refused.
      ...(clustered() ? {
        allowRequest: async (req: Request) => {
          if (new URL(req.url).searchParams.get("transport") === "polling") throw "websocket only (several cores)";
        },
      } : {}),
    });

    RealtimeManager.attach(this.socketEngine, {
      tenantId: null,
      getJwtSecret: () => null,
      getJwtSecretFor: (siteName) => {
        try {
          return getTenantInstance(siteName)?.jwtSecret ?? null;
        } catch {
          return null;
        }
      },
      getTokenNameFor: (siteName) => getTenantInstance(siteName)?.auth?.tokenName ?? null,
      isKnownTenant: (siteName) => !!tenantRegistry.get(siteName),
      isSignedIn: (siteName, user) => !!user.pass || requestContext.run({ tenant: { name: siteName } } as any, () => isSignedIn(user.name, user.sid)),
      // Debugger stream: the users who may open the Debugger page.
      canJoin: (siteName, channel, userId) => {
        if (!getTenantInstance(siteName)) return false;
        if (userId === "Administrator") return true;
        const can = (document, action) => requestContext.run({ tenant: { name: siteName } }, () => PermissionManager.can(document, action, userId));
        if (channel === "debug") return can("Debugger", "view");
        // doc:<Entity>/<name> — any view grant on the entity (the room only says "it changed";
        // the form reloads through the record's own permission check).
        if (channel.startsWith("doc:")) {
          const entity = channel.slice(4).split("/")[0];
          return !!entity && can(entity, "view");
        }
        return false;
      },
    });

    // HOST comes from config/core.json `host` (core-config coreEnvVars). The
    // public ports are the edge's: "127.0.0.1" keeps this one off the network.
    const host = process.env.HOST || undefined;
    // The terminal Tenant Manager asks this core to run restores (supervisor messages).
    installBackupIpc();
    // …and reports its health (heap, event-loop lag, requests in flight) to its Server tab.
    installHealthIpc(() => this.httpServer);
    // …and runs tests for its Tests tab, the same runs the desk's Debugger shows.
    installTestIpc();
    // …and answers Loopar Studio (bin/agent.ts): an app's Git account, its push, a new app.
    installBuilderIpc();

    // PORT was checked in initialize(): a number.
    try {
      this.httpServer = Bun.serve({
        // socket.io's engine first (its websocket handlers): it also brings its
        // own idleTimeout and maxRequestBodySize (1 MB, sized for socket.io
        // packets), which the options below must override — spread after
        // them, every upload over 1 MB was cut with a 413.
        ...this.socketEngine.handler(),
        port: Number(port),
        hostname: host,
        // Above socket.io's ping interval (25 s), or Bun drops idle realtime sockets.
        idleTimeout: 60,
        // The supervisor's overlap reload (production, Linux): the next core
        // binds beside this one; the kernel balances until this one drains.
        reusePort: process.env.LOOPAR_REUSE_PORT === '1',
        // Uploads: up to 20 files of 50 MB are bounded again by the body parser.
        maxRequestBodySize: 100 * 1024 * 1024,
        fetch: (request, bunServer) => this.#handle(request, bunServer),
      });
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "EADDRINUSE") {
        console.error(`\n❌ Core port ${port} is already in use.`);
        console.error(`   Inspect:  lsof -nP -iTCP:${port} -sTCP:LISTEN`);
        console.error(`   Change:   edit config/core.json (port) and restart.`);
        console.error(`   The core port is fixed — the CLI, the TUI and the supervisor reach the core on it — so it is not auto-shifted.\n`);
        process.exit(1);
      }
      throw err;
    }
    console.log(`Core server listening on ${host ? `${host}:` : ''}${port} — turn tenants On to serve them.` + installMessage);
    void this.#startEdge();
  }

  /**
   * The edge: :80 and (with HTTPS on) :443 with Let's Encrypt certificates
   * (config/core.json `edge`, see core/edge/edge.ts). Same handler as the
   * core port. Best-effort: if it can't bind, tenants stay on the core port.
   */
  async #startEdge() {
    const { edgeEnabled, edgeConfig } = await import('../config/core-config.ts');
    if (!edgeEnabled()) return;
    try {
      const [{ startEdge }, { routingTable }] = await Promise.all([
        import('../edge/edge.ts'),
        import('../../bin/tenant/tenant-builder.ts'),
      ]);
      const { fetch: _socketFetch, ...socketOptions } = this.socketEngine.handler();
      // Several cores: each serves the edge ports; the primary manages the
      // certificates and tells the others when they change.
      const primary = isPrimaryCore();
      const edge = await startEdge({
        config: edgeConfig(),
        manageCertificates: primary,
        onCertificates: () => broadcast('edge:certificates'),
        handler: (request, bunServer) => this.#handle(request, bunServer),
        routes: () => routingTable(),
        isKnownHost: (host) => !!tenantRegistry.resolveHost(host),
        serveOptions: { ...socketOptions, idleTimeout: 60, maxRequestBodySize: 100 * 1024 * 1024 },
      });
      if (!primary) onCluster('edge:certificates', () => edge.sync());
    } catch (err) {
      console.warn(`⚠️  Edge not started: ${(err as Error).message} — tenants stay on the core port.`);
    }
  }

  /**
   * Every request: realtime to socket.io's engine, build files straight from
   * disk (production), Vite's modules (development), the rest through the
   * pipeline.
   */
  async #handle(request: Request, bunServer: ReturnType<typeof Bun.serve>) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/ws/socket.io/")) {
      return this.socketEngine.handleRequest(request, bunServer as any);
    }
    if (this.serveProduction) {
      const built = await buildFileResponse(request, pathname);
      if (built) return built;
    } else if (this.vite) {
      const fromVite = await this.#viteResponse(request);
      if (fromVite) return fromVite;
    }
    const req = new HttpRequest(request, bunServer.requestIP(request)?.address ?? '');
    const res = new HttpResponse(req, { compress: this.serveProduction });
    server.handle(req, res);
    return res.done;
  }

  /** srvx's Node-style request/response for Vite's connect middlewares (development only). */
  #toNode: ((handler: unknown, request: Request) => Promise<Response>) | null = null;

  /**
   * Vite's dev middlewares (modules, HMR client, transforms) are Node
   * middlewares: GET/HEAD requests go through them first; what they pass on
   * comes back marked and the pipeline answers it.
   */
  async #viteResponse(request: Request): Promise<Response | null> {
    if (request.method !== 'GET' && request.method !== 'HEAD') return null;
    this.#toNode ??= (await import('srvx/node')).fetchNodeHandler as (handler: unknown, request: Request) => Promise<Response>;
    const response = await this.#toNode((req, res, _next) => {
      this.vite.middlewares(req, res, () => {
        res.statusCode = 404;
        res.setHeader(VITE_PASS, '1');
        res.end();
      });
    }, request);
    return response.headers.has(VITE_PASS) ? null : response;
  }
}