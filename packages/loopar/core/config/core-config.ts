'use strict';

/**
 * Core config — server-global settings (port, mode, shared cache, edge;
 * nothing per-tenant — the control plane is a tenant flag, see tenant-builder), read from config/core.json at the
 * project root. Bare-mode safe (fs + JSON only) so the CLI and the supervisor can read it
 * pre-framework; every getter falls back to process.env and then a sane
 * default, so a missing core.json never breaks boot.
 */

import fs from 'fs';
import path from 'pathe';

const CONFIG_PATH = path.join(process.cwd(), 'config', 'core.json');

/** config/core.json — every key optional (env vars and defaults fill in). */
export interface CoreConfigFile {
  port?: number | string;
  host?: string;
  nodeEnv?: string;
  debug?: boolean | string | number;
  sourceLock?: boolean | string | number;
  passwordRules?: boolean | string | number;
  instances?: number | string;
  socketCorsOrigin?: string;
  redis?: { host?: string; port?: number | string; password?: string; ttlPermissions?: number | string };
  /** The core's own :80/:443 with ACME certificates (see edgeConfig). */
  edge?: {
    enabled?: boolean | string | number;
    https?: boolean | string | number;
    email?: string;
    staging?: boolean | string | number;
    directory?: string;
    httpPort?: number | string;
    httpsPort?: number | string;
    host?: string;
    renewBeforeDays?: number | string;
    preflight?: boolean | string | number;
    redirectHttp?: boolean | string | number;
  };
  cloud?: { verifierUrl?: string; claimSecret?: string };
  [key: string]: unknown;
}

export interface RedisConfig {
  host: string | null;
  port: number;
  password: string | null;
  ttlPermissions: number;
}

let _cache: CoreConfigFile | null = null;

function load(): CoreConfigFile {
  if (_cache) return _cache;
  let file: CoreConfigFile = {};
  try {
    file = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) || {};
  } catch {
    file = {};
  }
  _cache = file;
  return file;
}

/** Force a re-read on next access (after writing config/core.json). */
export function reloadCoreConfig() { _cache = null; }

/** config/core.json as stored (a copy). */
export function readCoreConfig(): CoreConfigFile {
  return JSON.parse(JSON.stringify(load()));
}

function persist(next: CoreConfigFile) {
  if (!fs.existsSync(path.dirname(CONFIG_PATH))) fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
  _cache = next;
  return next;
}

/** Merge a patch into config/core.json and persist it (one-level merge for redis/edge/cloud). */
export function setCoreConfig(patch: CoreConfigFile = {}): CoreConfigFile {
  const current = load();
  const next = { ...current, ...patch };
  for (const k of ['redis', 'edge', 'cloud'] as const) {
    if (patch[k] && typeof patch[k] === 'object') {
      next[k] = { ...(current[k] || {}), ...patch[k] };
    }
  }
  return persist(next);
}

/** Remove a top-level key from config/core.json (migrations of old settings). */
export function dropCoreConfigKey(key: string): CoreConfigFile {
  const next = { ...load() };
  if (!(key in next)) return next;
  delete next[key];
  return persist(next);
}

/** Set the core mode (development | production) and persist it. */
export function setCoreMode(mode: string): CoreConfigFile {
  const m = String(mode).toLowerCase() === 'production' ? 'production' : 'development';
  return setCoreConfig({ nodeEnv: m });
}

const pick = (v: any, ...fallbacks: any[]): any => (v !== undefined && v !== null ? v : fallbacks.find(f => f !== undefined && f !== null));

/** Core HTTP port — the edge (:80/:443) hands every tenant domain's requests to the same handler. */
export function corePort() {
  return Number(pick(load().port, process.env.CORE_PORT, process.env.PORT, 3000));
}

/** Core mode — Vite (development) vs prebuilt dist (production), for ALL tenants. */
export function coreEnv() {
  return pick(load().nodeEnv, process.env.NODE_ENV, 'development');
}

/**
 * Debugger collector (requests, SQL, logs, errors — see core/debug). On by
 * default in development, off in production unless `"debug": true` in
 * config/core.json (or LOOPAR_DEBUG=1). Read at boot: restart to apply.
 */
export function debugEnabled() {
  const v = pick(load().debug, process.env.LOOPAR_DEBUG);
  if (v === undefined || v === null || v === '') return coreEnv() !== 'production';
  return v === true || v === 'true' || v === 1 || v === '1';
}

/**
 * Source lock (see core/auth/source-lock.ts): in production the documents that
 * are app source (entities, builders, App, Module, App Manager git actions)
 * can't be changed from the desk, not even by the Administrator. On by default
 * in production, off in development; `"sourceLock": false` in config/core.json
 * (or LOOPAR_SOURCE_LOCK=0) turns it off on a production server. Restart to apply.
 */
export function sourceLockEnabled() {
  const v = pick(load().sourceLock, process.env.LOOPAR_SOURCE_LOCK);
  if (v === undefined || v === null || v === '') return coreEnv() === 'production';
  return v === true || v === 'true' || v === 1 || v === '1';
}

/**
 * Password rules (System Settings → Security: minimum length, complexity) for
 * the passwords a person chooses. On by default in production, off in
 * development (any password goes); `"passwordRules": true|false` in
 * config/core.json (or LOOPAR_PASSWORD_RULES) decides either way.
 */
export function passwordRulesEnabled() {
  const v = pick(load().passwordRules, process.env.LOOPAR_PASSWORD_RULES);
  if (v === undefined || v === null || v === '') return coreEnv() === 'production';
  return v === true || v === 'true' || v === 1 || v === '1';
}

/**
 * Bind address of the core port. Loopback by default: the public ports are
 * the edge's (:80/:443), so nothing else needs this one. Set `"host": "0.0.0.0"` in config/core.json
 * to expose it (a proxy on another machine, a container network).
 */
export function coreHost() {
  return pick(load().host, process.env.HOST, '127.0.0.1');
}

/** Shared cache (Redis) config — one store, keyed per tenant. */
export function redisConfig(): RedisConfig {
  const r = load().redis || {};
  const host = pick(r.host, process.env.REDIS_HOST, null);
  return {
    host,
    port: Number(pick(r.port, process.env.REDIS_PORT, 6379)),
    password: pick(r.password, process.env.REDIS_PASSWORD, null),
    ttlPermissions: Number(pick(r.ttlPermissions, process.env.REDIS_TTL_PERMISSIONS, 300)),
  };
}

const flag = (v: any, fallback: boolean) =>
  v === undefined || v === null || v === '' ? fallback : v === true || v === 'true' || v === 1 || v === '1';

/**
 * Edge — the core's own front door (core/edge): it listens on :80 and, with
 * `https` on, on :443 with a Let's Encrypt certificate for every public
 * tenant/website domain. On by default; `https` defaults to on in production
 * and off in development (no public domains to validate there).
 *
 *   "edge": { "email": "you@example.com" }
 *
 * Options in config/core.json `edge`: `enabled` (false: the core port only —
 * a second install on the machine, or another proxy in front; LOOPAR_EDGE=0),
 * `https`, `email` (the CA's expiry notices), `staging` (Let's Encrypt's
 * test CA — untrusted certificates, generous rate limits), `directory`
 * (another ACME CA), `httpPort`/`httpsPort` (80/443), `host` (bind address,
 * all interfaces by default), `renewBeforeDays` (30), `preflight` (check a
 * domain reaches this server before asking the CA, on), `redirectHttp`
 * (http → https for domains with a certificate, on). Read at boot: restart
 * the core to apply (bin/edge-setup.ts prepares the machine on each start).
 */
export function edgeEnabled() {
  return flag(pick(load().edge?.enabled, process.env.LOOPAR_EDGE), true);
}

export function edgeConfig() {
  const e = load().edge || {};
  const staging = flag(e.staging, false);
  return {
    directoryUrl: e.directory || (staging
      ? 'https://acme-staging-v02.api.letsencrypt.org/directory'
      : 'https://acme-v02.api.letsencrypt.org/directory'),
    email: (e.email || null) as string | null,
    httpPort: Number(pick(e.httpPort, 80)),
    httpsPort: Number(pick(e.httpsPort, 443)),
    hostname: (e.host || undefined) as string | undefined,
    renewBeforeDays: Number(pick(e.renewBeforeDays, 30)),
    preflight: flag(e.preflight, true),
    redirectHttp: flag(e.redirectHttp, true),
    https: flag(e.https, coreEnv() === 'production'),
  };
}

export function socketCorsOrigin() {
  return pick(load().socketCorsOrigin, process.env.SOCKET_CORS_ORIGIN, null);
}

export function cloudConfig() {
  const c = load().cloud || {};
  return {
    verifierUrl: pick(c.verifierUrl, process.env.CLOUD_VERIFIER_URL, null),
    claimSecret: pick(c.claimSecret, process.env.CLOUD_CLAIM_SECRET, null),
  };
}

/**
 * Flattened env map injected at spawn (the supervisor) — the single point that turns
 * config/core.json into the process.env.* the runtime reads.
 */
export function coreEnvVars(): Record<string, string | boolean> {
  const env: Record<string, string | boolean> = {
    NODE_ENV: coreEnv(),
    PORT: String(corePort()),
    HOST: coreHost(),
    IS_LOOPAR: true,
  };
  const r = redisConfig();
  if (r.host) {
    env.REDIS_HOST = r.host;
    env.REDIS_PORT = String(r.port);
    if (r.password) env.REDIS_PASSWORD = r.password;
    env.REDIS_TTL_PERMISSIONS = String(r.ttlPermissions);
  }
  const cors = socketCorsOrigin();
  if (cors) env.SOCKET_CORS_ORIGIN = cors;
  const cloud = cloudConfig();
  if (cloud.verifierUrl) env.CLOUD_VERIFIER_URL = cloud.verifierUrl;
  if (cloud.claimSecret) env.CLOUD_CLAIM_SECRET = cloud.claimSecret;
  return env;
}

/**
 * How many cores serve the port, from core.json `instances` (positive int or
 * "max" = one per CPU, default 1). Only in production on Linux (Bun.serve
 * reusePort); development stays at one. See core/cluster/cluster.ts.
 */
export function coreInstances() {
  const v = load().instances;
  if (v === 'max' || v === -1 || v === '-1') return 'max';
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
}

/**
 * Should THIS process run singleton background jobs (email queue,
 * provisioning sweep)? Only one core must, to avoid duplicate sends:
 * LOOPAR_ROLE=jobs → yes; =web → no; otherwise only the primary core
 * (LOOPAR_CORE_INDEX 0, see core/cluster/cluster.ts); a single core always runs them.
 */
export function shouldRunJobs() {
  const role = process.env.LOOPAR_ROLE;
  if (role === 'jobs') return true;
  if (role === 'web') return false;
  const index = process.env.LOOPAR_CORE_INDEX;
  return index === undefined || index === '0';
}
