'use strict';

import { RedisClient, type RedisOptions } from 'bun';
import { redisConfig } from '../config/core-config.ts';

/**
 * Shared Redis client factory for the core (the "generator"). Redis is the
 * coherence layer that makes multi-worker safe: the shared cache,
 * the socket.io cross-worker adapter, and the global rate-limit store all ride
 * on it. With no Redis host configured (single-process deployments) these
 * callers fall back to in-process behavior — correct for ONE worker, not many.
 *
 * Clients are Bun's built-in RedisClient (RESP3, auto-pipelined); raw
 * commands go through `client.send(command, args)`.
 */

/** True when a Redis host is configured (config/core.json -> redis, or env). */
export function redisEnabled(): boolean {
  return !!redisConfig().host;
}

/** redis://[:password@]host:port from core config, or null without a host. */
export function redisUrl(): string | null {
  const c = redisConfig();
  if (!c.host) return null;
  const auth = c.password ? `:${encodeURIComponent(c.password)}@` : '';
  return `redis://${auth}${c.host}:${c.port || 6379}`;
}

// A server that stays down for a while must not exhaust the retries: Bun gives
// up after `maxRetries` (default 20) and never reconnects on its own after that.
const KEEP_RETRYING = 2 ** 31 - 1;

/**
 * A fresh client from core config, or null when Redis isn't configured.
 * Callers needing their own connection (socket.io pub + sub, rate-limit) call
 * this independently. It connects on its first command.
 */
export function createRedisClient(overrides: RedisOptions = {}): RedisClient | null {
  const url = redisUrl();
  if (!url) return null;
  const client = new RedisClient(url, { maxRetries: KEEP_RETRYING, ...overrides });
  // A configured-but-unreachable Redis must not crash the core: report and go on.
  client.onclose = (err) => { if (err) console.warn('[Redis] connection closed:', err.message); };
  return client;
}
