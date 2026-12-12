import { RedisClient } from "bun";
import type { CacheStore } from "./cache-store.ts";

export interface RedisStoreOptions {
  host?: string;
  port?: number;
  password?: string | null;
  ttl?: number;
}

/** Cache store on Bun's built-in Redis client. Failed reads/writes degrade to a cache miss. */
export class RedisStore implements CacheStore {
  #client: RedisClient;
  #ttl: number;

  constructor({ host = "127.0.0.1", port = 6379, password, ttl = 3600 }: RedisStoreOptions = {}) {
    this.#ttl = ttl;
    const auth = password ? `:${encodeURIComponent(password)}@` : "";
    this.#client = new RedisClient(`redis://${auth}${host}:${port}`, {
      // While Redis is down, commands fail fast (cache miss) instead of queueing.
      enableOfflineQueue: false,
      maxRetries: 2 ** 31 - 1,
    });
    this.#client.onclose = (err) => {
      if (err) console.warn("[Redis] Connection error:", err.message);
    };
  }

  /**
   * Connect, or reject within `timeoutMs`: the client keeps retrying while
   * Redis is down, so an unbounded connect() would hang the boot instead of
   * letting the cache fall back to memory.
   */
  async connect(timeoutMs = 3000) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.#client.connect(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`no answer from Redis in ${timeoutMs} ms`)), timeoutMs);
        }),
      ]);
    } catch (err) {
      this.#client.close();
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async hget(hash: string, field: string) {
    try {
      return await this.#client.hget(hash, field);
    } catch {
      return null;
    }
  }

  async hset(hash: string, field: string, value: string) {
    try {
      await this.#client.hset(hash, field, value);
    } catch {
    }
  }

  async hdel(hash: string, field?: string | null) {
    try {
      // Without a field the whole hash goes, as in MemoryStore (HDEL needs one).
      if (field) await this.#client.hdel(hash, field);
      else await this.#client.del(hash);
    } catch {
    }
  }

  async expire(hash: string, ttl: number) {
    await this.#client.expire(hash, ttl);
  }

  async quit() {
    this.#client.close();
  }
}
