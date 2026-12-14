import { loopar } from "loopar";

/**
 * SVG of the icons drawn by name (DynamicIcon), cached per page.
 *
 * - Server render: a resolver (server-icons.ts, set by entry-server) gives
 *   any icon synchronously; the render records the ones it drew.
 * - Client: the icons of the server render arrive in __META__.__ICONS__ and
 *   are primed before hydration. An icon first needed later (a client-side
 *   navigation) is asked to the server; the names asked in the same tick go
 *   in one request.
 */

type Entry = { svg: string; source: string | null; hex: string | null };

class IconManager {
  declare cache: Map<string, Entry>;
  declare inflight: Map<string, Promise<Entry | null>>;
  declare resolver: ((name: string) => Entry | null) | null;
  declare queue: Map<string, (entry: Entry | null) => void> | null;

  constructor() {
    this.cache = new Map();
    this.inflight = new Map();
    this.resolver = null;
    this.queue = null;
  }

  /** Server only: resolves any icon synchronously (see server-icons.ts). */
  setResolver(resolver?: ((name: string) => Entry | null) | null) {
    this.resolver = resolver || null;
  }

  has(name?) {
    return Boolean(name) && this.cache.has(name);
  }

  getCached(name?) {
    if (!name) return null;
    const cached = this.cache.get(name);
    if (cached) return cached;
    if (!this.resolver) return null;
    const resolved = this.resolver(name);
    if (resolved) this.cache.set(name, resolved);
    return resolved ?? null;
  }

  prime(name?, entry?) {
    if (!name || !entry?.svg) return null;
    if (!this.cache.has(name)) {
      this.cache.set(name, {
        svg: entry.svg,
        source: entry.source ?? null,
        hex: entry.hex ?? null,
      });
    }
    return this.cache.get(name);
  }

  /** Every icon of `icons` ({ name: entry }), e.g. __META__.__ICONS__. */
  primeAll(icons?: Record<string, any>) {
    for (const [name, entry] of Object.entries(icons || {})) this.prime(name, entry);
  }

  fetch(name?) {
    if (!name) return Promise.resolve(null);
    const cached = this.getCached(name);
    if (cached) return Promise.resolve(cached);
    if (this.inflight.has(name)) return this.inflight.get(name);

    const promise = new Promise<Entry | null>((resolve) => {
      if (!this.queue) {
        this.queue = new Map();
        queueMicrotask(() => this.#flush());
      }
      this.queue.set(name, resolve);
    });
    this.inflight.set(name, promise);
    return promise;
  }

  /** One request for the names asked in this tick. */
  async #flush() {
    const queue = this.queue;
    this.queue = null;
    if (!queue?.size) return;
    const names = [...queue.keys()];
    let icons: Record<string, any> = {};
    try {
      const r = await loopar.call("Icon Manager", "getSvgs", {
        query: { names: names.join(",") },
        freeze: false,
      });
      icons = r?.icons || {};
    } catch {
      icons = {};
    }
    for (const name of names) {
      const entry = this.prime(name, icons[name]) ?? null;
      this.inflight.delete(name);
      queue.get(name)?.(entry);
    }
  }

  resolve(icon?) {
    const value = icon?.value;
    if (!value) return null;

    if (icon.formattedValue && typeof icon.formattedValue === "string") {
      this.prime(value, {
        svg: icon.formattedValue,
        source: icon.source ?? null,
        hex: icon.hex ?? null,
      });
    }

    const cached = this.getCached(value);
    if (cached) return cached;

    return this.fetch(value);
  }

  invalidate(name?) {
    if (!name) return;
    this.cache.delete(name);
    this.inflight.delete(name);
  }

  clear() {
    this.cache.clear();
    this.inflight.clear();
  }
}

// One instance per page even if the bundler loads this module twice.
const iconManager: IconManager = ((globalThis as any).__LOOPAR_ICON_MANAGER__ ??= new IconManager());

export default iconManager;
export { IconManager };
