import Redis from "ioredis";
import type { CacheStore } from "./cache-store.ts";

export interface RedisStoreOptions {
  host?: string;
  port?: number;
  password?: string | null;
  ttl?: number;
}

export class RedisStore implements CacheStore {
  #client: Redis;
  #ttl: number;

  constructor({ host = "127.0.0.1", port = 6379, password, ttl = 3600 }: RedisStoreOptions = {}) {
    this.#ttl = ttl;
    this.#client = new Redis({
      host, port, password: password ?? undefined,
      protocol: 2, // RESP2 — see redis-client.ts
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 200, 5000),
      enableOfflineQueue: false,
    });

    this.#client.on("error", (err) => {
      console.warn("[Redis] Connection error:", err.message);
    });
  }

  async connect() {
    await this.#client.connect();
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
    await this.#client.quit();
  }
}