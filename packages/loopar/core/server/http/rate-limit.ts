import type { Handler } from './app.ts';
import type { HttpRequest } from './request.ts';
import type { HttpResponse } from './response.ts';

/** A Redis client that runs raw commands (Bun.redis). */
interface CommandClient {
  send(command: string, args: string[]): Promise<unknown>;
}

export interface RateLimitOptions {
  windowMs: number;
  /** Requests a client may make per window (may depend on the workspace). */
  max: number | (() => number | Promise<number>);
  /** Shared counter across processes; without it each process counts alone. */
  redis?: CommandClient | null;
  prefix?: string;
  /** Answer once the limit is passed. */
  handler: (req: HttpRequest, res: HttpResponse) => void;
}

/**
 * Fixed-window limit per client address, with the standard RateLimit-*
 * headers. A Redis failure lets the request through: a limiter must never
 * take the site down.
 */
export function rateLimit({ windowMs, max, redis = null, prefix = 'rl:', handler }: RateLimitOptions): Handler {
  const counters = new Map<string, { count: number; resetAt: number }>();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of counters) if (entry.resetAt <= now) counters.delete(key);
  }, windowMs);
  sweep.unref?.();

  const hit = async (key: string): Promise<{ count: number; resetAt: number }> => {
    if (redis) {
      const redisKey = prefix + key;
      const count = Number(await redis.send('INCR', [redisKey]));
      if (count === 1) await redis.send('PEXPIRE', [redisKey, String(windowMs)]);
      const ttl = Number(await redis.send('PTTL', [redisKey]));
      return { count, resetAt: Date.now() + (ttl > 0 ? ttl : windowMs) };
    }
    const now = Date.now();
    let entry = counters.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      counters.set(key, entry);
    }
    entry.count++;
    return entry;
  };

  return async (req, res, next) => {
    const limit = typeof max === 'function' ? await max() : max;
    let state: { count: number; resetAt: number };
    try {
      state = await hit(req.ip || 'unknown');
    } catch (err) {
      console.warn('[rate-limit] counter unavailable, request let through:', (err as Error)?.message);
      return next();
    }
    const resetSeconds = Math.max(0, Math.ceil((state.resetAt - Date.now()) / 1000));
    res.setHeader('RateLimit-Policy', `${limit};w=${Math.round(windowMs / 1000)}`);
    res.setHeader('RateLimit-Limit', limit);
    res.setHeader('RateLimit-Remaining', Math.max(0, limit - state.count));
    res.setHeader('RateLimit-Reset', resetSeconds);
    if (state.count > limit) {
      res.setHeader('Retry-After', resetSeconds);
      return handler(req, res);
    }
    next();
  };
}
