'use strict';

/**
 * Storage lent by a control plane. A workspace whose config.json carries
 * `storage: { tenant, entity, folder }` keeps its new files in the storage
 * that control plane configured (its `S3 Storage`…), under a folder of its
 * own. The credentials stay in the control plane: they are read there each
 * time the driver is built and never reach the workspace.
 *
 * - `folder` is unique to the grant (`<tenant>-<random>`): two servers sharing
 *   a bucket, or a workspace created again under an old name, never meet.
 * - The driver registers as `inherited`, next to the workspace's own `s3`:
 *   every file is read and deleted in the storage that holds it.
 * - The workspace's own remote storage, when it chose one, wins for new files.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'pathe';
import { loopar, getOrCreateTenantInstance, getTenantInstance } from '../../loopar.ts';
import { tenant } from '../../../bin/tenant/tenant-builder.ts';
import { requestContext } from '../../server/router/request-context.ts';
import { broadcast, onCluster } from '../../cluster/cluster.ts';
import type { StorageDriver } from './storage-driver.ts';

export const INHERITED = 'inherited';

/** A new grant for `name`: the storage `entity` of the control plane `from`. */
export function storageGrant(name: string, from: string, entity: string) {
  return { tenant: from, entity, folder: `${name.replace(/[^\w-]+/g, '-')}-${crypto.randomBytes(5).toString('hex')}` };
}

/** The driver a control plane lends to `name`, or null when it has no grant. Throws when it can't be used. */
export async function inheritedDriver(name = loopar.tenantId): Promise<StorageDriver | null> {
  const grant = tenant.readTenant(name)?.storage;
  if (!grant) return null;
  if (grant.tenant === name || !tenant.isControlPlane(grant.tenant)) throw new Error(`"${grant.tenant}" is not a control plane`);
  await getOrCreateTenantInstance(grant.tenant);
  const driver = await requestContext.run({ tenant: { name: grant.tenant } as any }, async () => {
    const doc: any = await loopar.getDocument(grant.entity);
    if (typeof doc?.buildDriver !== 'function') throw new Error(`"${grant.entity}" is not a storage`);
    return await doc.buildDriver() as StorageDriver;
  });
  Object.defineProperty(driver, 'name', { value: INHERITED });
  driver.tenantFolder = grant.folder;
  return driver;
}

/** Re-apply the storages of a workspace that is loaded (its grant changed), in every core. */
export async function refreshStorage(name: string) {
  broadcast('storage:refresh', name);
  await refreshHere(name);
}
onCluster('storage:refresh', (name: string) => refreshHere(name));

async function refreshHere(name: string) {
  if (!getTenantInstance(name)) return;
  await requestContext.run({ tenant: { name } as any }, () => loopar.applyStorage())
    .catch((e) => console.warn(`[storage] ${name}: storages not refreshed:`, e?.message || e));
}

/** The control plane saved one of its storages: whoever borrows it gets the new settings. */
export async function refreshBorrowers(from = loopar.tenantId) {
  if (!tenant.isControlPlane(from)) return;
  for (const t of tenant.tenants()) if (t.storage?.tenant === from) await refreshStorage(t.name);
}

/**
 * Delete the files a workspace kept in the lent storage, when it goes for
 * good. Not when another workspace of this server has the same folder.
 */
export async function purgeInherited(name: string) {
  const folder = tenant.readTenant(name)?.storage?.folder;
  if (!folder || tenant.tenants().some((t) => t.name !== name && t.storage?.folder === folder)) return 0;
  return await (await inheritedDriver(name))!.purge();
}

/** How many files of the workspace are in the lent storage (from their mirrors). */
export function lentFiles(name: string) {
  let count = 0;
  const base = path.join(process.cwd(), 'sites', name, 'uploads');
  for (const visibility of ['public', 'private']) {
    let files: string[] = [];
    try { files = fs.readdirSync(path.join(base, visibility)); } catch { continue; }
    for (const file of files) {
      if (!file.endsWith('.meta.json')) continue;
      try { if (JSON.parse(fs.readFileSync(path.join(base, visibility, file), 'utf8')).storage_driver === INHERITED) count++; } catch { /* unreadable */ }
    }
  }
  return count;
}
