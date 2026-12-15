'use strict';

/**
 * TenantRegistry — read-only, cached view of the physical tenant catalog
 * (`sites/<name>/.env`) with Host → tenant resolution.
 */

import { tenant as tenantStore } from '../../bin/tenant/tenant-builder.ts';
import type { TenantEntry } from '../types.ts';
import { broadcast, onCluster } from '../cluster/cluster.ts';

const TTL_MS = 5_000;

class TenantRegistry {
  #byHost = new Map<string, TenantEntry>();
  #byName = new Map<string, TenantEntry>();
  #builtAt = 0;

  #isStale() {
    return this.#builtAt === 0 || (Date.now() - this.#builtAt) > TTL_MS;
  }

  #rebuild() {
    const byHost = new Map<string, TenantEntry>();
    const byName = new Map<string, TenantEntry>();

    for (const t of tenantStore.tenants()) {
      // t is normalized by tenant-builder: { name, domain, status, online }.
      const name = t.name;
      const domain = String(t.domain || `${name}.localhost`).toLowerCase();
      const entry: TenantEntry = {
        name,
        domain,
        status: t.status,
        suspended: t.status === 'suspended',
        restoredAt: t.restoredAt || null,
      };

      byName.set(name.toLowerCase(), entry);
      byHost.set(domain, entry);
      byHost.set(`${name.toLowerCase()}.localhost`, entry);

      // Websites: `webApp` tells the request which app renders the web
      // workspace. Each also gets a local alias <domain>.localhost
      // (site.dev → site.dev.localhost) to try it without DNS.
      for (const [siteDomain, webApp] of Object.entries(t.sites || {})) {
        const siteEntry: TenantEntry = { ...entry, webApp };
        byHost.set(siteDomain, siteEntry);
        byHost.set(`${siteDomain}.localhost`, siteEntry);
      }
    }

    this.#byHost = byHost;
    this.#byName = byName;
    this.#builtAt = Date.now();
  }

  all(): TenantEntry[] {
    if (this.#isStale()) this.#rebuild();
    return [...this.#byName.values()];
  }

  get(name: string | null | undefined): TenantEntry | null {
    if (!name) return null;
    if (this.#isStale()) this.#rebuild();
    return this.#byName.get(String(name).toLowerCase()) || null;
  }

  /**
   * Resolve an HTTP Host header to a tenant entry, or null.
   * Strips the port and lowercases — `site.localhost:3102` and
   * `site.example.com` both resolve.
   */
  resolveHost(host: string | null | undefined): TenantEntry | null {

    if (!host) return null;
    if (this.#isStale()) this.#rebuild();
    const bare = String(host).toLowerCase().split(':')[0];
    return this.#byHost.get(bare) || null;
  }

  /** Force a rebuild on next access (call after mutating sites/), in every core. */
  invalidate() {
    this.#builtAt = 0;
    broadcast('tenants:invalidate');
  }

  /** A rebuild on next access here only (another core changed sites/). */
  invalidateHere() {
    this.#builtAt = 0;
  }
}

export const tenantRegistry = new TenantRegistry();
onCluster('tenants:invalidate', () => tenantRegistry.invalidateHere());
