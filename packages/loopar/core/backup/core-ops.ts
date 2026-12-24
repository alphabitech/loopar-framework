'use strict';

/**
 * Backups inside the running core: the maintenance gate (requests of a
 * tenant being restored or migrated get a 503), unplugging the tenant so it
 * re-initializes on the new data, and background jobs the desk follows by
 * polling.
 */

import { loopar, getTenantInstance, getOrCreateTenantInstance, evictTenantInstanceHere } from '../loopar.ts';
import { askCores, broadcast, onCluster } from '../cluster/cluster.ts';
import { hookManager } from '../HookManager.ts';
import { PermissionManager } from '../auth/PermissionManager.ts';
import { requestContext } from '../server/router/request-context.ts';
import { tenantRegistry } from '../server/tenant-registry.ts';
import { currentActor, recordAppChange } from '../document/app-history.ts';
import { createBackup, restoreBackup, listLocalBackups } from './engine.ts';
import { readSettingsBare } from './settings.ts';
import { migrateDatabase, MIGRATION_TARGETS } from '../db-migration/migrate.ts';
import { fileSource } from '../db-migration/portable.ts';
import { clearData, checkClear } from '../document/clear-data.ts';
import type { Loopar } from '../loopar.ts';
import type { OnStep } from './engine.ts';
import type { BackupSettings } from './settings.ts';

/** A background backup/restore/migration/clear of a tenant, as the desk polls it. */
export interface BackupJob {
  id: string;
  type: string;
  step: string;
  startedAt: string;
  finishedAt: string | null;
  ok: boolean | null;
  error: string | null;
  result: unknown;
  /** Rejected values of a migration, listed under the error. */
  issues?: unknown;
  warnings?: unknown;
}

/** A tenant's instance, stamped with the restore it was built from (see server.ts). */
type PluggedTenant = Loopar & { __restoredAt?: string | null };

const maintenance = new Map<string, string>(); // tenant → why it is closed ('restore' | 'migrate' | 'clear')
const jobs = new Map<string, BackupJob>();

/** Is this tenant closed for maintenance right now? (server.ts answers its requests with a 503) */
export const isRestoring = (tenant: string) => maintenance.has(tenant);

/** Why the tenant is closed ('restore' | 'migrate' | 'clear'), or null when it is open. */
export const maintenanceReason = (tenant: string) => maintenance.get(tenant) ?? null;

/**
 * Close a tenant's connections and drop its in-memory state (hooks, cached
 * permissions, the instance), so the next request initializes it from what
 * is now on disk. In every core: resolves once the others did too (a restore
 * replaces the files they would still have open).
 */
export async function unplugTenant(name: string) {
  await Promise.all([unplugHere(name), askCores('tenant:unplug', name, { timeoutMs: 10_000 })]);
}

async function unplugHere(name: string) {
  const inst = getTenantInstance(name);
  if (!inst) return true;
  await requestContext.run({ tenant: { name } }, async () => {
    try { await inst.db?.close?.(); } catch { /* already closed */ }
    try { PermissionManager.invalidate(); } catch { /* nothing cached */ }
  });
  hookManager.unregisterTenant(name);
  evictTenantInstanceHere(name);
  return true;
}
onCluster('tenant:unplug', (name: string) => unplugHere(name));

/** Close the tenant to requests (restore, migration, clear), in every core. */
function closeTenant(tenant: string, why: string) {
  maintenance.set(tenant, why);
  broadcast('tenant:maintenance', [tenant, why]);
}

/** Open it again, in every core. */
function reopenTenant(tenant: string) {
  maintenance.delete(tenant);
  broadcast('tenant:maintenance', [tenant, null]);
}
onCluster('tenant:maintenance', ([tenant, why]: [string, string | null]) => {
  if (why) maintenance.set(tenant, why);
  else maintenance.delete(tenant);
});

/** Requests already inside the tenant get a moment to finish before its DB closes. */
const DRAIN_MS = 1500;

/** The tenant's current/last background job (null when none ran since the core started). */
export const backupJob = (tenant: string) => jobs.get(tenant) ?? null;

function startJob(tenant: string, type: string, fn: (onStep: OnStep) => Promise<unknown>): BackupJob {
  const current = jobs.get(tenant);
  if (current && !current.finishedAt) {
    throw Object.assign(new Error(`A ${current.type} of this site is already running.`), { status: 409 });
  }
  const job: BackupJob = { id: `${Date.now().toString(36)}`, type, step: 'starting', startedAt: new Date().toISOString(), finishedAt: null, ok: null, error: null, result: null };
  jobs.set(tenant, job);
  const onStep = (step) => { job.step = step; };
  // Detached from the request: a restore outlives the tenant's own requests.
  setImmediate(() => {
    fn(onStep)
      .then((result) => { job.ok = true; job.result = result; })
      .catch((e) => {
        job.ok = false;
        job.error = e?.message || String(e);
        // Details the desk lists under the error (rejected values of a migration).
        if (e?.issues) job.issues = e.issues;
        if (e?.warnings) job.warnings = e.warnings;
        console.error(`[backup] ${type} of ${tenant} failed:`, e);
      })
      .finally(() => { job.finishedAt = new Date().toISOString(); job.step = 'done'; });
  });
  return job;
}

/** Back up a tenant in the background (desk "Backup now"). */
export function startBackupJob({ root = process.cwd(), tenant, settings, kind = 'manual' }: { root?: string; tenant: string; settings?: BackupSettings; kind?: string }) {
  return startJob(tenant, 'backup', (onStep) => createBackup({ root, tenant, kind, settings, onStep }));
}

/**
 * Restore a tenant in place, in the background: snapshot, gate its
 * requests, swap the files/DB, re-initialize on the next request.
 */
export function startRestoreJob({ root = process.cwd(), tenant, file, passphrase, settings }: { root?: string; tenant: string; file: string; passphrase?: string; settings?: BackupSettings }) {
  const actor = currentActor();
  return startJob(tenant, 'restore', (onStep) => restoreBackup({
    root, tenant, file, passphrase, settings, mode: 'replace', requireMadeHere: true, onStep,
    // Loopar's format: copied into a new database of the tenant's engine by
    // the same code that moves a tenant between engines (the export is the
    // source), while the tenant still runs on its current database.
    restorePortable: async (dir, { onStep: step }) => {
      const inst: PluggedTenant = await getOrCreateTenantInstance(tenant);
      if (inst && inst.__restoredAt === undefined) inst.__restoredAt = tenantRegistry.get(tenant)?.restoredAt ?? null;
      return await requestContext.run({ tenant: { name: tenant } }, async () => {
        const current = loopar.getDbConfig() || {};
        const dialect = String(current.dialect || '').toLowerCase();
        if (!MIGRATION_TARGETS.includes(dialect)) {
          throw Object.assign(new Error(`A backup in Loopar's format restores into ${MIGRATION_TARGETS.join(', ')}; "${tenant}" uses ${dialect || 'an unknown engine'}.`), { status: 400 });
        }
        // apply: false → the result carries the new database's config and the previous one.
        const result = await migrateDatabase({
          from: fileSource(dir),
          target: { dialect, connection: current.connection || {} },
          apply: false,
          onStep: step,
        }) as Awaited<ReturnType<typeof migrateDatabase>> & { config: Record<string, unknown>; previous: string | null };
        return { config: result.config, database: result.database, previous: result.previous };
      });
    },
    beforeSwap: async (t) => {
      closeTenant(t, 'restore');
      await new Promise((r) => setTimeout(r, DRAIN_MS));
      await unplugTenant(t);
    },
    afterSwap: async (t, ok) => {
      tenantRegistry.invalidate();
      reopenTenant(t);
      if (ok) recordAppChange({ action: 'restore', note: file, ...actor }, t);
    },
  }));
}

/**
 * Move a tenant's database to another engine, in the background (Tenant
 * Manager). A pre-migrate snapshot is taken first; the tenant answers
 * "maintenance" while its records are copied, then re-initializes on the new
 * database. With `test` the copy is made, checked and dropped, and the tenant
 * stays open on its current database the whole time.
 */
export function startMigrationJob({ root = process.cwd(), tenant, target, test = false }: { root?: string; tenant: string; target: Parameters<typeof migrateDatabase>[0]['target']; test?: boolean }) {
  return startJob(tenant, test ? 'migration test' : 'migration', async (onStep) => {
    let snapshot: string | null = null;
    if (!test) {
      onStep('safety');
      const settings = await readSettingsBare(root, tenant);
      snapshot = (await createBackup({ root, tenant, kind: 'pre-migrate', settings, upload: false })).file;
      closeTenant(tenant, 'migrate');
      await new Promise((r) => setTimeout(r, DRAIN_MS));
    }
    try {
      const inst: PluggedTenant = await getOrCreateTenantInstance(tenant);
      // Stamp it like server.ts does for the instances it creates: otherwise
      // the tenant's next request (a test run keeps it open) takes it for a
      // stale, pre-restore instance and unplugs it — closing the database
      // the copy is reading.
      if (inst && inst.__restoredAt === undefined) inst.__restoredAt = tenantRegistry.get(tenant)?.restoredAt ?? null;
      const result = await requestContext.run({ tenant: { name: tenant } }, () =>
        migrateDatabase({ target, test, onStep }));
      if (!test) {
        // The instance still holds the old connection: the next request
        // initializes the tenant on the new database.
        await unplugTenant(tenant);
        tenantRegistry.invalidate();
      }
      return { ...result, snapshot };
    } finally {
      reopenTenant(tenant);
    }
  });
}

/**
 * Clear data (Tenant Manager): empties the tenant's transactions — and its
 * master data with `masters` — keeping configuration, users and apps
 * (core/document/clear-data.ts). What would block it is checked first; then
 * a pre-clear snapshot is taken (the way back), the tenant answers
 * "maintenance" while records go, and it re-initializes on its next request.
 */
export function startClearJob({ root = process.cwd(), tenant, masters = false }: { root?: string; tenant: string; masters?: boolean }) {
  return startJob(tenant, 'clear', async (onStep) => {
    const inst: PluggedTenant = await getOrCreateTenantInstance(tenant);
    // See startMigrationJob: an unstamped instance would be unplugged by the tenant's next request.
    if (inst && inst.__restoredAt === undefined) inst.__restoredAt = tenantRegistry.get(tenant)?.restoredAt ?? null;
    const inTenant = <T,>(fn: () => T): T => requestContext.run({ tenant: { name: tenant } }, fn);

    onStep('Checking what stays and what goes');
    await inTenant(() => checkClear({ masters }));

    onStep('Backing up first');
    const settings = await readSettingsBare(root, tenant);
    const format = settings.db_format === 'loopar' ? 'loopar' : 'auto';
    const note = masters ? 'before clearing transactions and master data' : 'before clearing transactions';
    const snapshot = (await createBackup({ root, tenant, kind: 'pre-clear', settings, upload: false, note, format })).file;

    closeTenant(tenant, 'clear');
    await new Promise((r) => setTimeout(r, DRAIN_MS));
    try {
      const report: Record<string, unknown> = await inTenant(() => clearData({ masters, onStep }));
      // Caches (permissions, hooks, the instance) re-initialize on the emptied data.
      await unplugTenant(tenant);
      return { ...report, snapshot };
    } finally {
      reopenTenant(tenant);
    }
  });
}

const SAFETY_WINDOW_MS = 10 * 60 * 1000;

/**
 * Local snapshot of a tenant before an app is installed, updated or
 * uninstalled (Installer). One per 10 minutes: an update installs several
 * apps in a row. A failure never blocks the operation; it is returned
 * (`{ file, error }`) so the caller can say there is no snapshot to go back to.
 */
export async function safetySnapshot(tenant: string, note: string | null = null, root = process.cwd()): Promise<{ file: string | null; error: string | null }> {

  try {
    const recent = listLocalBackups(root, tenant).find((b) => b.kind === 'pre-update');
    if (recent && Date.now() - recent.date.getTime() < SAFETY_WINDOW_MS) return { file: recent.file, error: null };
    const settings = await readSettingsBare(root, tenant);
    // A snapshot must not fail for a missing dump tool: "native" falls back to Loopar's format here.
    const format = settings.db_format === 'loopar' ? 'loopar' : 'auto';
    const result = await createBackup({ root, tenant, kind: 'pre-update', settings, upload: false, note, format });
    console.log(`[backup] snapshot before update: ${result.file}`);
    return { file: result.file, error: null };
  } catch (e) {
    console.warn(`[backup] snapshot before update failed (continuing): ${e.message}`);
    return { file: null, error: e.message || String(e) };
  }
}
