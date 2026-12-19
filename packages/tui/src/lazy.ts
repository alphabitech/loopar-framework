/**
 * The heavy parts of the framework the TUI uses only when you act: the
 * tenant operations and the backup engine (both bring knex and the database
 * drivers). They load after the first frame (preload), not before it — the
 * TUI shows up at once and they are ready by the time a key asks for them.
 *
 *   const ops = await tenantOps();      // anywhere async
 *   backupLib.ready?.listLocalBackups()  // sync code: null until loaded
 */
type TenantOps = typeof import("loopar/bin/tenant/tenant-ops");
type BackupLib = typeof import("loopar/core/backup/index");

let ops: Promise<TenantOps> | null = null;
let backup: Promise<BackupLib> | null = null;

export const tenantOps = () => (ops ??= import("loopar/bin/tenant/tenant-ops"));

export const backupLib = Object.assign(
  () => (backup ??= import("loopar/core/backup/index").then((m) => (backupLib.ready = m))),
  { ready: null as BackupLib | null },
);

/** Load both in the background (after the first frame). */
export function preload() {
  setTimeout(() => { void tenantOps(); void backupLib(); }, 0);
}
