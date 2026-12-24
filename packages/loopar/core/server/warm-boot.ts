'use strict';

/**
 * Boot warm-up and supervisor readiness for the core process.
 *
 * Why this exists: app server code (models, controllers) used to load lazily,
 * on the first request that needed it. Node caches each ES module by URL for
 * the life of the process, so after a `git pull` of an app the running core
 * served a MIX of versions — modules already imported kept the old code,
 * modules imported later read the new files from disk.
 *
 * Warming every active tenant and importing every model/controller of its
 * installed apps at boot turns the process into a consistent snapshot of the
 * code on disk when it started: a pull does not leak in until the next
 * reload. Imports use the exact paths the router and documentManage use, so
 * they hit the same ESM cache entries at request time.
 *
 * Only after the warm-up does the process tell the supervisor it is ready
 * (waitReady in packages/loopar/bin/process-manager.ts), so a reload hands traffic to a process that
 * already serves every tenant without a cold first request.
 */

import { fileManage } from '../file-manage.ts';
import { requestContext } from './router/request-context.ts';
import type { Loopar } from '../loopar.ts';
import type { EntityRef } from '../types.ts';
import { tenantRegistry } from './tenant-registry.ts';
import { stopSiblings } from '../cluster/cluster.ts';
import { edge } from '../edge/edge.ts';
import { noteLoadedCode } from './loaded-code.ts';

const TENANT_WARM_TIMEOUT_MS = Number(process.env.TENANT_WARM_TIMEOUT_MS ?? 20000);
const SHUTDOWN_GRACE_MS = 8000;

const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

/** Import every model and controller of the tenant's installed apps. */
async function preloadServerModules(inst: Loopar, seen: Set<string>) {
  let loaded = 0;
  let failed = 0;

  for (const ref of Object.values(inst.getRefs() || {}) as EntityRef[]) {

    if (!ref?.__ROOT__ || !ref.__NAME__) continue;

    const files = [
      inst.makePath(ref.__ROOT__, `${ref.__NAME__}`),               // documentManage #importDocument
      inst.makePath(ref.__ROOT__, `${ref.__NAME__}Controller`),     // router executeController
    ];

    for (const file of files) {
      if (seen.has(file)) continue;
      seen.add(file);

      try {
        if (await fileManage.importClass(file, () => null)) loaded++;
      } catch (err) {
        failed++;
        console.warn(`[boot] preload failed for ${file}: ${err?.message || err}`);
      }
    }
  }

  return { loaded, failed };
}

/**
 * Connect every active tenant and preload its server code. Never throws: a
 * broken tenant is logged and skipped, it must not keep the core from
 * becoming ready for the others.
 */
type GetInstance = (tenant: string, options: { appsBasePath?: string }) => Promise<Loopar>;

async function warmTenants(getOrCreateTenantInstance: GetInstance, appsBasePath?: string) {
  const seen = new Set<string>();
  const stats = { tenants: 0, modules: 0, failed: 0 };

  for (const t of tenantRegistry.all()) {
    if (t.suspended) continue;

    try {
      const inst = await withTimeout(
        getOrCreateTenantInstance(t.name, { appsBasePath }),
        TENANT_WARM_TIMEOUT_MS,
        `tenant ${t.name} init`
      );

      const { loaded, failed } = await requestContext.run(
        { tenant: { name: t.name } },
        () => preloadServerModules(inst, seen)
      );

      stats.tenants++;
      stats.modules += loaded;
      stats.failed += failed;
    } catch (err) {
      stats.failed++;
      console.warn(`[boot] tenant ${t.name} not warmed: ${err?.message || err}`);
    }
  }

  return stats;
}

/**
 * Drain on SIGINT/SIGTERM (the supervisor sends SIGINT to the old core once the
 * new one is ready, and on stop): stop accepting connections, let in-flight requests finish, exit.
 * Long-lived sockets (realtime) are cut by the grace timer.
 */
function installGracefulShutdown(httpServer: ReturnType<typeof Bun.serve>) {
  let closing = false;

  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    console.log(`[core] ${signal} — draining connections…`);

    // The other cores (if any) drain with this one.
    stopSiblings();
    // stop() refuses new connections and resolves once in-flight requests end.
    // The edge's :80/:443 drain too: over HTTP/2 a visitor's whole page rides one connection.
    Promise.allSettled([httpServer.stop(), edge?.drain()]).then(() => process.exit(0));
    setTimeout(() => process.exit(0), SHUTDOWN_GRACE_MS).unref();
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

/**
 * Called by startCore() after the server is initialized: wait for the port,
 * warm tenants, signal the supervisor. `ready` is sent even if the warm-up
 * fails, so a bad tenant never blocks a reload (its listenTimeout is the backstop).
 */
export async function warmAndSignalReady({ server, getOrCreateTenantInstance, appsBasePath, siblings }: {
  server: { httpServer?: ReturnType<typeof Bun.serve> | null; serveProduction?: boolean };
  getOrCreateTenantInstance: GetInstance;
  appsBasePath?: string;
  /** The other cores starting (primary, several cores): ready waits for them. */
  siblings?: Promise<unknown>;
}) {
  const started = Date.now();
  const httpServer = server.httpServer;
  noteLoadedCode();

  try {
    const stats = await warmTenants(getOrCreateTenantInstance, appsBasePath);
    console.log(
      `[boot] warmed ${stats.tenants} tenant(s), preloaded ${stats.modules} server module(s)` +
      (stats.failed ? `, ${stats.failed} failure(s)` : '') +
      ` in ${Date.now() - started}ms`
    );
  } catch (err) {
    console.warn(`[boot] warm-up aborted: ${err?.message || err}`);
  } finally {
    if (server.serveProduction && httpServer) installGracefulShutdown(httpServer);
    await siblings?.catch((e) => console.warn(`[cluster] ${e?.message || e}`));
    if (typeof process.send === 'function') process.send('ready');
  }
}
