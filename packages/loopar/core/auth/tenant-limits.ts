'use strict';

/**
 * Tenant limits — caps a workspace carries in sites/<tenant>/config.json
 * (`limits: { users, storage_gb }`), set by whoever operates the server (Tenant Manager,
 * a billing app). No limit configured = unlimited.
 *
 * Users: desk users only (user_type "System") that are not disabled. Web
 * users (portal/site visitors) never count. Going over the limit never
 * disables anyone: it only stops new desk users until the count is back
 * under it.
 */

import fs from 'node:fs';
import path from 'pathe';
import { loopar } from '../loopar.ts';
import { tenant } from '../../bin/tenant/tenant-builder.ts';
import { requestContext } from '../server/router/request-context.ts';

const truthy = (v) => [1, '1', true, 'true'].includes(v);
const isDeskUser = (row) => !!row && String(row.user_type || 'System') !== 'Web' && !truthy(row.disabled);

/** The user limit of a tenant, or null when it has none. */
export function userLimit(tenantName = loopar.tenantId) {
  const n = parseInt(String(tenant.readTenant(tenantName)?.limits?.users ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Active desk users of the current tenant. */
export async function deskUserCount({ except = null } = {}) {
  const rows = await loopar.db.getAll('User', ['name', 'user_type', 'disabled']);
  return rows.filter((row) => row.name !== except && isDeskUser(row)).length;
}

/**
 * Refuses a User save that would add an active desk user beyond the limit:
 * a new one, a disabled one being enabled, a web user becoming a desk user.
 */
export async function assertUserLimit(user) {
  const limit = userLimit();
  if (!limit || !isDeskUser({ user_type: user.user_type, disabled: user.disabled })) return;

  if (!user.__IS_NEW__) {
    const stored = await loopar.db.getRow('User', user.__DOCUMENT_NAME__ || user.name, ['user_type', 'disabled']);
    if (isDeskUser(stored)) return; // already counted: nothing is added
  }

  const used = await deskUserCount({ except: user.__IS_NEW__ ? null : user.name });
  if (used >= limit) {
    loopar.throw({
      code: 403,
      title: 'User limit reached',
      message: `This workspace includes ${limit} user${limit === 1 ? '' : 's'} and ${used} ${used === 1 ? 'is' : 'are'} active. Disable one or upgrade the plan to add more.`,
    });
  }
}

/**
 * Users of ANOTHER tenant, for whoever operates it (a control plane): its
 * limit and, when that tenant is loaded in this core, how many it uses
 * (`used` is null otherwise — a tenant is never booted just to count).
 */
export async function tenantUserUsage(tenantName, getInstance) {
  const limit = userLimit(tenantName);
  let used = null;
  try {
    if (getInstance?.(tenantName)) {
      used = await requestContext.run({ tenant: { name: tenantName } }, () => deskUserCount());
    }
  } catch (_) { used = null; }
  return { limit, used };
}

// ── Storage ─────────────────────────────────────────────────────────
//
// `limits.storage_gb`: the files the workspace uploaded, public and private,
// kept where its operator pays for them — this server or the storage it lends
// (storage/inherited.ts) — plus those of an app made only for it (a site
// created from a template). Files in a storage of its own, thumbnails, the
// code of shared apps and the database don't count. Over the limit nothing is deleted
// or hidden: it only stops new files.

const GB = 1024 ** 3;
const OPERATOR_STORAGES = new Set(['local', 'inherited']);
const SCAN_TTL_MS = 60_000;
/** Per tenant: bytes counted from the files, plus what was stored since. */
const counted = new Map<string, { at: number; bytes: number }>();

/** The storage limit of a tenant in bytes, or null when it has none. */
export function storageLimit(tenantName = loopar.tenantId) {
  const n = Number(tenant.readTenant(tenantName)?.limits?.storage_gb);
  return Number.isFinite(n) && n > 0 ? n * GB : null;
}

/** Bytes of the files directly in `dir`: a mirror's `size`, else the file's. */
function bytesIn(dir: string) {
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
  const files = new Set(entries.filter((e) => e.isFile()).map((e) => e.name));
  let bytes = 0;
  for (const name of files) {
    if (name.endsWith('.tmp')) continue;
    try {
      if (!name.endsWith('.meta.json')) { bytes += fs.statSync(path.join(dir, name)).size; continue; }
      if (files.has(name.slice(0, -'.meta.json'.length))) continue; // counted by its file
      const meta = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
      if (OPERATOR_STORAGES.has(meta.storage_driver || 'local')) bytes += Number(meta.size) || 0;
    } catch { /* removed meanwhile, or unreadable */ }
  }
  return bytes;
}

function countFiles(tenantName: string) {
  const root = process.cwd();
  const roots = [path.join(root, 'sites', tenantName)];
  let apps: string[] = [];
  try { apps = fs.readdirSync(path.join(root, 'apps')); } catch { /* no apps folder */ }
  for (const app of apps) {
    try {
      const { App } = JSON.parse(fs.readFileSync(path.join(root, 'apps', app, 'installer.json'), 'utf8'));
      if (App?.owner_tenant === tenantName) roots.push(path.join(root, 'apps', app));
    } catch { /* not an app */ }
  }
  return roots.reduce((sum, dir) => sum + bytesIn(path.join(dir, 'uploads', 'public')) + bytesIn(path.join(dir, 'uploads', 'private')), 0);
}

function usedBytes(tenantName: string, { fresh = false } = {}) {
  let entry = counted.get(tenantName);
  if (fresh || !entry || Date.now() - entry.at > SCAN_TTL_MS) {
    entry = { at: Date.now(), bytes: countFiles(tenantName) };
    counted.set(tenantName, entry);
  }
  return entry;
}

const readable = (bytes: number) => (bytes >= GB ? `${+(bytes / GB).toFixed(2)} GB` : `${+(bytes / 1024 ** 2).toFixed(1)} MB`);

/**
 * Takes `bytes` of the workspace's space before storing a file, or refuses.
 * `0` asks only whether there is any left; a storage of the workspace's own
 * (`driver`) has no limit here. Returns how to give them back when
 * the file wasn't stored.
 */
export async function reserveStorage(bytes: number, driver = 'local'): Promise<() => void> {
  const limit = storageLimit();
  if (!limit || !OPERATOR_STORAGES.has(driver)) return () => {};
  const name = loopar.tenantId;
  // Close to the limit the remembered count isn't enough: count again.
  const fits = (used: number) => (bytes > 0 ? used + bytes <= limit : used < limit);
  let entry = usedBytes(name);
  if (!fits(entry.bytes)) entry = usedBytes(name, { fresh: true });
  if (!fits(entry.bytes)) {
    loopar.throw({
      code: 403,
      title: 'Storage full',
      message: `This workspace includes ${readable(limit)} for files and ${readable(entry.bytes)} are in use${bytes > 0 ? `: this one needs ${readable(bytes)}` : ''}. Delete files you don't need or upgrade the plan.`,
    });
  }
  entry.bytes += bytes;
  return () => { entry.bytes -= bytes; };
}

/** A file was deleted: the next question counts again. */
export const freeStorage = (tenantName = loopar.tenantId) => { counted.delete(tenantName); };

/** { limit, used } in bytes, for the File Manager; null when there is no limit. */
export function storageUsage(tenantName = loopar.tenantId) {
  const limit = storageLimit(tenantName);
  return limit ? { limit, used: usedBytes(tenantName).bytes } : null;
}

/** The same for whoever operates the tenant, limit or not (`limit` null = none). */
export function tenantStorageUsage(tenantName: string) {
  return { limit: storageLimit(tenantName), used: usedBytes(tenantName).bytes };
}
