/** What CacheManager needs from a store: one hash per namespace (`<tenant>:<type>`). */
export interface CacheStore {
  hget(hash: string, field: string): Promise<string | null>;
  hset(hash: string, field: string, value: string): Promise<void>;
  /** Without `field`, the whole hash goes. */
  hdel(hash: string, field?: string | null): Promise<void>;
  expire(hash: string, ttl: number): Promise<void>;
  quit(): Promise<void>;
}

/** In-process store: one worker's heap (see CacheManager on clusters). */
export class MemoryStore implements CacheStore {
  #store = new Map<string, string>();

  async hget(hash: string, field: string) {
    return this.#store.get(`${hash}:${field}`) ?? null;
  }

  async hset(hash: string, field: string, value: string) {
    this.#store.set(`${hash}:${field}`, value);
  }

  async hdel(hash: string, field?: string | null) {
    if (field) {
      this.#store.delete(`${hash}:${field}`);
    } else {
      for (const key of this.#store.keys()) {
        if (key.startsWith(`${hash}:`)) this.#store.delete(key);
      }
    }
  }

  async expire(_hash: string, _ttl: number) {}
  async quit() {}
}
