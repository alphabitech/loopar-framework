'use strict';

/**
 * Backups of a tenant: one archive with its database, its site folder
 * (config.json — whose secretKey decrypts the tenant's stored secrets —,
 * uploads, themes) and a manifest. Optionally encrypted, copied to a remote
 * destination, pruned by retention, and restorable in place or as a new
 * tenant.
 *
 * Framework-free on purpose (the CLI and the TUI use it when a tenant won't
 * boot). The core adds the request gate and the tenant re-init through the
 * `beforeSwap` / `afterSwap` hooks of restoreBackup (see core-ops.js).
 *
 *   backups/<tenant>/<tenant>__<YYYYMMDDTHHMMSSZ>__<kind>.tar.gz[.enc]
 *   backups/<tenant>/<same>.json        sidecar: manifest + size + sha256
 *
 * Archive layout: manifest.json · database/<dump> · site/<sites/<tenant> minus database/ and sessions/>
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as tar from 'tar';
import { encryptFile, decryptStream, isEncryptedFile } from './crypto.ts';
import { backupsToDelete } from './retention.ts';
import { dumpDatabase, restoreDatabase, readDbConfig, dialectOf, siteDir, appVersions } from './database.ts';
import { readSettingsBare } from './settings.ts';
import { makeDestination } from './destinations/index.ts';
import type { BackupDestination } from './destinations/index.ts';
import type { BackupSettings } from './settings.ts';
import type { DatabaseDump } from './database.ts';

/** Progress callback: the step a backup or restore is on. */
export type OnStep = (step: string) => void;

/** manifest.json of an archive (and, with file/size/sha256/encrypted, its local sidecar). */
export interface BackupManifest {
  format: string;
  version: number;
  tenant: string;
  kind: string;
  note: string | null;
  createdAt: string;
  host: string;
  framework: Record<string, unknown> | null;
  apps: Record<string, string | null>;
  database: Omit<DatabaseDump, 'file'> & { file: string; size: number; sha256: string };
  files: { included: boolean };
  /** The backup the saved state descends from (lineage). */
  parent?: string | null;
  file?: string;
  size?: number;
  sha256?: string;
  encrypted?: boolean;
}

/** A backup of the tenant's folder under backups/ (listLocalBackups). */
export interface LocalBackup {
  file: string;
  tenant: string;
  date: Date;
  kind: string;
  encrypted: boolean;
  size: number;
  sha256: string | null;
  manifest: BackupManifest | null;
}

export interface CreateBackupOptions {
  root?: string;
  tenant: string;
  /** manual | scheduled | pre-update | pre-restore | pre-migrate | pre-clear */
  kind?: string;
  /** Backup Settings (read from the tenant when omitted). */
  settings?: BackupSettings;
  /** Copy to the remote destination. */
  upload?: boolean;
  /** Apply retention afterwards. */
  prune?: boolean;
  /** Never pruned by this run. */
  keep?: string[];
  /** Free text kept in the manifest. */
  note?: string | null;
  /** Database format: auto | native | loopar (default: the settings'). */
  format?: string | null;
  onStep?: OnStep;
  /** Take the tenant's backup lock (false when the caller holds it). */
  lock?: boolean;
}

export interface CreatedBackup {
  file: string;
  path: string;
  size: number;
  sha256: string;
  encrypted: boolean;
  manifest: BackupManifest;
  remote: { destination: string | null; ok: boolean | null; error: string | null };
  pruned: string[];
}

/** A database restored in Loopar's format (restorePortable, provided by the core). */
export interface PortableRestore {
  config: Record<string, unknown>;
  database?: string;
  previous?: string;
}

export interface RestoreBackupOptions {
  root?: string;
  /** Tenant the backup belongs to (its folder under backups/). */
  tenant: string;
  /** Backup file name. */
  file: string;
  /** For encrypted backups (default: the tenant's settings). */
  passphrase?: string;
  settings?: BackupSettings;
  mode?: 'replace' | 'new';
  /** New tenant name (mode 'new'). */
  target?: string;
  /** Server databases only from archives this server made (the desk). */
  requireMadeHere?: boolean;
  restorePortable?: ((dir: string, options: { onStep: OnStep }) => Promise<PortableRestore>) | null;
  /** Stop serving the tenant (core: gate + unplug). */
  beforeSwap?: (target: string) => Promise<void>;
  /** Serve again. */
  afterSwap?: (target: string, ok: boolean) => Promise<void>;
  onStep?: OnStep;
}

export const BACKUP_FORMAT = 'loopar-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_KINDS = ['manual', 'scheduled', 'pre-update', 'pre-restore', 'pre-migrate', 'pre-clear', 'uploaded'];
const NAME_RE = /^([\w.-]+?)__(\d{8}T\d{6}Z)__([a-z-]+)\.tar\.gz(\.enc)?$/;
const EXCLUDED_DIRS = new Set(['database', 'sessions']);

const stampOf = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
const dateOfStamp = (s: string) => new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}Z`);

export function backupsRoot(root: string) {
  return path.join(root, 'backups');
}

export function backupsDir(root: string, tenant: string) {
  return path.join(backupsRoot(root), tenant);
}

export function backupFileName(tenant: string, kind: string, date = new Date(), encrypted = false) {
  return `${tenant}__${stampOf(date)}__${kind}.tar.gz${encrypted ? '.enc' : ''}`;
}

/** { tenant, date, kind, encrypted } of a backup file name, or null. */
export function parseBackupName(file: string | null | undefined): { tenant: string; date: Date; kind: string; encrypted: boolean } | null {
  const m = NAME_RE.exec(String(file || ''));
  if (!m) return null;
  return { tenant: m[1], date: dateOfStamp(m[2]), kind: m[3], encrypted: !!m[4] };
}

const safeName = (file: string) => {
  if (!parseBackupName(file) || file.includes('/') || file.includes('\\')) throw Object.assign(new Error(`Not a backup file name: ${file}`), { status: 400 });
  return file;
};

async function sha256File(file: string) {
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('hex');
}

/** Fingerprint of a folder's files (a Loopar database export): every file, by name. */
async function sha256Folder(dir: string) {
  const lines = [];
  for (const f of fs.readdirSync(dir).sort()) lines.push(`${f}:${await sha256File(path.join(dir, f))}`);
  return crypto.createHash('sha256').update(lines.join('\n')).digest('hex');
}

function frameworkInfo(root: string) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    return { name: pkg.name, version: pkg.version };
  } catch {
    return { name: 'loopar', version: null };
  }
}

/** rm -rf that tolerates files still being released (SQLite journals, slow mounts). */
const rmrf = (p: string) => fs.promises.rm(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});

async function workDir(root: string, label: string) {
  const dir = path.join(backupsRoot(root), '.work', `${label}-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  await fs.promises.mkdir(dir, { recursive: true });
  return dir;
}

// ─── Lock (one backup/restore per tenant, across processes) ─────────────────

async function withLock<T>(root: string, tenant: string, fn: () => Promise<T>): Promise<T> {
  const dir = backupsDir(root, tenant);
  await fs.promises.mkdir(dir, { recursive: true });
  const lock = path.join(dir, '.lock');
  const take = () => fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
  try {
    take();
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const pid = Number(fs.readFileSync(lock, 'utf8')) || 0;
    let alive = false;
    try { if (pid) { process.kill(pid, 0); alive = true; } } catch { alive = false; }
    if (alive && pid !== process.pid) throw Object.assign(new Error(`A backup or restore of "${tenant}" is already running (pid ${pid}).`), { status: 409 });
    if (pid === process.pid) throw Object.assign(new Error(`A backup or restore of "${tenant}" is already running.`), { status: 409 });
    // Two processes may find the same stale lock: only the one whose rename wins clears it.
    const stale = `${lock}.${process.pid}.${Date.now()}`;
    try { fs.renameSync(lock, stale); fs.rmSync(stale, { force: true }); } catch { /* the other one did */ }
    take();
  }
  try {
    return await fn();
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

// Checksums of the archives this server made for the tenant. A server
// database (MySQL/PostgreSQL) is only restored from the desk out of one of
// these: a dump replays SQL with the server's DB credentials, so an archive
// from anywhere else (an upload, a file planted on the remote) goes through
// the operator's CLI.
const LEDGER = '.made';

/**
 * Lineage (the snapshot tree): HEAD names the backup the tenant's current
 * state descends from — the last one taken, or the one restored. Each new
 * backup records it as its `parent` and becomes the new HEAD; a restore
 * moves HEAD to the restored backup, so what comes after branches from it.
 */
const HEAD = 'HEAD';
export function readHead(root: string, tenant: string): string | null {
  try { return fs.readFileSync(path.join(backupsDir(root, tenant), HEAD), 'utf8').trim() || null; } catch { return null; }
}
async function writeHead(root: string, tenant: string, file: string | null) {
  await fs.promises.mkdir(backupsDir(root, tenant), { recursive: true });
  const p = path.join(backupsDir(root, tenant), HEAD);
  if (file) await fs.promises.writeFile(p, `${file}\n`);
  else await fs.promises.rm(p, { force: true });
}

/**
 * The parent of the next backup: HEAD, or — when there is none yet (backups
 * made before lineage was recorded) — the newest backup this server made,
 * so the history stays one tree instead of starting a new root.
 */
function nextParent(root: string, tenant: string) {
  const head = readHead(root, tenant);
  if (head && fs.existsSync(path.join(backupsDir(root, tenant), head))) return head;
  return listLocalBackups(root, tenant).find((b) => b.kind !== 'uploaded')?.file ?? null;
}

/**
 * Keep the tree whole when a backup goes away (VMware's "delete snapshot"):
 * its children are re-hung from its own parent and HEAD moves up to it.
 * Only the local sidecars are rewritten; the manifest inside each archive
 * keeps the parent it was made with.
 */
async function detachFromLineage(root: string, tenant: string, file: string) {
  const dir = backupsDir(root, tenant);
  const own = readSidecar(path.join(dir, file));
  const hasParent = !!own && 'parent' in own;
  const parent = hasParent ? own.parent : undefined;
  for (const b of listLocalBackups(root, tenant)) {
    if (b.file === file || b.manifest?.parent !== file) continue;
    const side = { ...b.manifest };
    if (hasParent) side.parent = parent;
    else delete side.parent;
    await fs.promises.writeFile(path.join(dir, `${b.file}.json`), JSON.stringify(side, null, 2));
  }
  if (readHead(root, tenant) === file) await writeHead(root, tenant, parent ?? null);
}

/** Was this archive made by this server (for this tenant)? */
export async function madeHere(root: string, tenant: string, archive: string) {
  let lines;
  try { lines = (await fs.promises.readFile(path.join(backupsDir(root, tenant), LEDGER), 'utf8')).split('\n'); } catch { return false; }
  const sum = await sha256File(archive);
  return lines.includes(sum);
}

// ─── Create ───────────────────────────────────────────────────────────────────

/** Back up a tenant (see CreateBackupOptions). */
export async function createBackup({ root = process.cwd(), tenant, kind = 'manual', settings, upload = true, prune = true, keep = [], note = null, format = null, onStep = () => {}, lock = true }: CreateBackupOptions = {} as CreateBackupOptions): Promise<CreatedBackup> {
  if (!tenant || !fs.existsSync(siteDir(root, tenant))) throw Object.assign(new Error(`Tenant "${tenant}" not found.`), { status: 404 });
  if (!BACKUP_KINDS.includes(kind)) throw new Error(`Unknown backup kind "${kind}".`);
  const run = async () => {
    settings ??= await readSettingsBare(root, tenant);
    const destination = upload ? makeDestination(settings) : null;
    const encrypt = !!(settings.encrypt && settings.passphrase);
    if (destination && settings.encrypt && !settings.passphrase) {
      throw new Error('Set an encryption passphrase in Backup Settings before sending backups to a remote destination (or turn encryption off).');
    }

    const work = await workDir(root, `${tenant}-backup`);
    try {
      onStep('database');
      await fs.promises.mkdir(path.join(work, 'database'));
      // auto: native when this server has the engine's tools, else Loopar's own format.
      const db = await dumpDatabase(root, tenant, path.join(work, 'database'), {
        format: format || settings.db_format || 'auto',
        onStep: (step) => onStep(`database: ${step}`),
      });
      const dbPath = path.join(work, 'database', db.file);
      // A Loopar export is a folder: its size and fingerprint cover all of its files.
      const isFolder = fs.statSync(dbPath).isDirectory();
      const dbSize = isFolder
        ? fs.readdirSync(dbPath).reduce((n, f) => n + fs.statSync(path.join(dbPath, f)).size, 0)
        : fs.statSync(dbPath).size;
      const dbSha = isFolder ? await sha256Folder(dbPath) : await sha256File(dbPath);

      const date = new Date();
      const manifest: BackupManifest = {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        tenant,
        kind,
        note,
        createdAt: date.toISOString(),
        host: os.hostname(),
        framework: frameworkInfo(root),
        apps: await appVersions(root, tenant),
        // format: native (the engine's own dump; restores on the same engine, with `requires`)
        // or loopar (core/db-migration/portable.ts; restores on any engine, needs nothing).
        database: { dialect: db.dialect, format: db.format, requires: db.requires, file: `database/${db.file}`, size: dbSize, sha256: dbSha },
        files: { included: !!settings.include_files },
        // The backup the state being saved descends from (see HEAD).
        parent: nextParent(root, tenant),
      };
      await fs.promises.writeFile(path.join(work, 'manifest.json'), JSON.stringify(manifest, null, 2));

      onStep('archive');
      const entries = ['manifest.json', 'database'];
      if (settings.include_files) {
        await fs.promises.symlink(siteDir(root, tenant), path.join(work, 'site'), 'dir');
        entries.push('site');
      } else {
        // Still keep config.json: without its secretKey the stored secrets are lost.
        await fs.promises.mkdir(path.join(work, 'site', 'config'), { recursive: true });
        for (const f of ['config.json', path.join('config', 'db.config.json')]) {
          const src = path.join(siteDir(root, tenant), f);
          if (fs.existsSync(src)) await fs.promises.copyFile(src, path.join(work, 'site', f));
        }
        entries.push('site');
      }
      const plain = path.join(work, 'archive.tar.gz');
      await tar.c({
        gzip: true, cwd: work, file: plain, portable: true, follow: true,
        filter: (p) => {
          const parts = p.replace(/^\.\//, '').split('/');
          if (parts[0] === 'site' && EXCLUDED_DIRS.has(parts[1])) return false;
          return !/\.sqlite-(wal|shm|journal)$/.test(p);
        },
      }, entries);

      const dir = backupsDir(root, tenant);
      await fs.promises.mkdir(dir, { recursive: true });
      const file = backupFileName(tenant, kind, date, encrypt);
      const final = path.join(dir, file);
      if (encrypt) {
        onStep('encrypt');
        await encryptFile(plain, `${final}.part`, settings.passphrase);
      } else {
        await fs.promises.copyFile(plain, `${final}.part`);
      }
      await fs.promises.rename(`${final}.part`, final);

      const size = fs.statSync(final).size;
      const sha256 = await sha256File(final);
      const sidecar = { ...manifest, file, size, sha256, encrypted: encrypt };
      await fs.promises.writeFile(`${final}.json`, JSON.stringify(sidecar, null, 2));
      await fs.promises.appendFile(path.join(dir, LEDGER), `${sha256}\n`);
      await writeHead(root, tenant, file);

      const remote: CreatedBackup['remote'] = { destination: destination?.name ?? null, ok: null, error: null };
      if (destination) {
        onStep('upload');
        try {
          await destination.upload(final, tenant, file);
          await destination.upload(`${final}.json`, tenant, `${file}.json`);
          remote.ok = true;
        } catch (e) {
          remote.ok = false;
          remote.error = e.message;
        }
      }

      let pruned: string[] = [];
      if (prune) {
        onStep('prune');
        pruned = await pruneBackups({ root, tenant, settings, destination, keep });
      }
      return { file, path: final, size, sha256, encrypted: encrypt, manifest: sidecar, remote, pruned };
    } finally {
      await rmrf(work);
    }
  };
  return lock ? await withLock(root, tenant, run) : await run();
}

// ─── List / delete / prune ────────────────────────────────────────────────────

function readSidecar(file: string): BackupManifest | null {
  try { return JSON.parse(fs.readFileSync(`${file}.json`, 'utf8')); } catch { return null; }
}

/** Local backups of a tenant, newest first. */
export function listLocalBackups(root: string, tenant: string): LocalBackup[] {
  const dir = backupsDir(root, tenant);
  let names: string[] = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names
    .filter((n) => parseBackupName(n))
    .map((n) => {
      const p = path.join(dir, n);
      const meta = parseBackupName(n);
      const side = readSidecar(p);
      return { file: n, ...meta, size: fs.statSync(p).size, sha256: side?.sha256 ?? null, manifest: side };
    })
    .sort((a, b) => Number(b.date) - Number(a.date));
}

/**
 * Local and remote backups of a tenant, merged by file name, newest first.
 * @returns {Promise<{ rows: Array, destination: string|null, remoteError: string|null }>}
 */
export async function listBackups({ root = process.cwd(), tenant, settings, remote = true }: { root?: string; tenant: string; settings?: BackupSettings; remote?: boolean } = {} as { tenant: string }) {
  settings ??= await readSettingsBare(root, tenant);
  const rows = new Map<string, LocalBackup & { local: boolean; remote: boolean }>(listLocalBackups(root, tenant).map((b) => [b.file, { ...b, local: true, remote: false }]));
  let destination: BackupDestination | null = null;
  let remoteError: string | null = null;
  if (remote) {
    try {
      destination = makeDestination(settings);
      if (destination) {
        for (const f of await destination.list(tenant)) {
          const meta = parseBackupName(f.file);
          if (!meta || meta.tenant !== tenant) continue;
          const row = rows.get(f.file);
          if (row) row.remote = true;
          else rows.set(f.file, { file: f.file, ...meta, size: f.size, sha256: null, manifest: null, local: false, remote: true });
        }
      }
    } catch (e) {
      remoteError = e.message;
    }
  }
  return { rows: [...rows.values()].sort((a, b) => Number(b.date) - Number(a.date)), destination: destination?.name ?? null, remoteError };
}

export async function deleteBackup({ root = process.cwd(), tenant, file, settings, where = 'both' }: { root?: string; tenant: string; file: string; settings?: BackupSettings; where?: 'local' | 'remote' | 'both' } = {} as { tenant: string; file: string }) {
  safeName(file);
  if (where !== 'remote') {
    const p = path.join(backupsDir(root, tenant), file);
    if (fs.existsSync(p)) await detachFromLineage(root, tenant, file);
    await fs.promises.rm(p, { force: true });
    await fs.promises.rm(`${p}.json`, { force: true });
  }
  if (where !== 'local') {
    settings ??= await readSettingsBare(root, tenant);
    const destination = makeDestination(settings);
    if (destination) {
      await destination.remove(tenant, file);
      await destination.remove(tenant, `${file}.json`).catch(() => {});
    }
  }
}

/**
 * Apply retention to local and remote copies. Never pruned: the backup the
 * site comes from (HEAD) and any in `keep` (the one being restored).
 * @returns {string[]} deleted file names
 */
export async function pruneBackups({ root = process.cwd(), tenant, settings, destination, keep = [] }: { root?: string; tenant: string; settings?: BackupSettings; destination?: BackupDestination | null; keep?: string[] } = {} as { tenant: string }): Promise<string[]> {
  settings ??= await readSettingsBare(root, tenant);
  const retention = { daily: settings.keep_daily, weekly: settings.keep_weekly, monthly: settings.keep_monthly };
  const removed: string[] = [];
  const protectedNames = new Set([readHead(root, tenant), ...keep].filter(Boolean));
  const prunable = (names: string[]) => names.filter((n) => !protectedNames.has(n));
  const local = listLocalBackups(root, tenant).map((b) => ({ name: b.file, kind: b.kind, date: b.date }));
  for (const name of prunable(backupsToDelete(local, retention))) {
    await deleteBackup({ root, tenant, file: name, where: 'local' });
    removed.push(name);
  }
  destination ??= makeDestination(settings);
  if (destination) {
    try {
      const remote = (await destination.list(tenant))
        .map((f) => ({ name: f.file, ...parseBackupName(f.file) }))
        .filter((b) => b.kind);
      for (const name of prunable(backupsToDelete(remote, retention))) {
        await destination.remove(tenant, name);
        await destination.remove(tenant, `${name}.json`).catch(() => {});
        if (!removed.includes(name)) removed.push(name);
      }
    } catch {
      // A remote that can't be listed now is pruned on the next run.
    }
  }
  return removed;
}

/** Local path of a backup, downloading it from the destination when it's only remote. */
export async function fetchBackup({ root = process.cwd(), tenant, file, settings }: { root?: string; tenant: string; file: string; settings?: BackupSettings } = {} as { tenant: string; file: string }): Promise<string> {
  safeName(file);
  const p = path.join(backupsDir(root, tenant), file);
  if (fs.existsSync(p)) return p;
  settings ??= await readSettingsBare(root, tenant);
  const destination = makeDestination(settings);
  if (!destination) throw Object.assign(new Error(`Backup ${file} not found.`), { status: 404 });
  await fs.promises.mkdir(path.dirname(p), { recursive: true });
  await destination.download(tenant, file, `${p}.part`);
  // Whatever answered must at least look like a backup (gzip or our encrypted format).
  const head = Buffer.alloc(8);
  const fd = fs.openSync(`${p}.part`, 'r');
  try { fs.readSync(fd, head, 0, 8, 0); } finally { fs.closeSync(fd); }
  if (!(head[0] === 0x1f && head[1] === 0x8b) && !isEncryptedFile(`${p}.part`)) {
    await fs.promises.rm(`${p}.part`, { force: true });
    throw Object.assign(new Error(`The destination did not return a backup for ${file}.`), { status: 502 });
  }
  await fs.promises.rename(`${p}.part`, p);
  await destination.download(tenant, `${file}.json`, `${p}.json`).catch(() => {});
  return p;
}

/**
 * Store an archive uploaded by a user (another server, an older download)
 * under this tenant's backups. Its content is checked on restore.
 */
const MAX_UPLOADED = 10;

export async function importBackup({ root = process.cwd(), tenant, source, originalName = '' }: { root?: string; tenant: string; source: string; originalName?: string } = {} as { tenant: string; source: string }) {
  const head = Buffer.alloc(8);
  const fd = fs.openSync(source, 'r');
  try { fs.readSync(fd, head, 0, 8, 0); } finally { fs.closeSync(fd); }
  const encrypted = isEncryptedFile(source);
  if (!encrypted && !(head[0] === 0x1f && head[1] === 0x8b)) throw Object.assign(new Error('Not a Loopar backup (expected a .tar.gz or .tar.gz.enc archive).'), { status: 400 });
  const file = backupFileName(tenant, 'uploaded', new Date(), encrypted);
  const dir = backupsDir(root, tenant);
  await fs.promises.mkdir(dir, { recursive: true });
  const kept = listLocalBackups(root, tenant).filter((b) => b.kind === 'uploaded');
  if (kept.length >= MAX_UPLOADED) {
    throw Object.assign(new Error(`There are already ${MAX_UPLOADED} uploaded backups: delete one first.`), { status: 409 });
  }
  try {
    await fs.promises.copyFile(source, path.join(dir, file), fs.constants.COPYFILE_EXCL);
  } catch (e) {
    if (e.code === 'EEXIST') throw Object.assign(new Error('Another upload just landed: try again.'), { status: 409 });
    throw e;
  }
  void originalName;
  return { file };
}

// ─── Restore ──────────────────────────────────────────────────────────────────

const MAX_EXPANSION = 50;
const MIN_EXTRACT_LIMIT = 1024 ** 3;
const DIALECTS = ['sqlite', 'mysql', 'postgres'];

/** Extract an archive (decrypting it when needed) and check its manifest and database checksum. */
export async function extractBackup(file: string, passphrase: string | null | undefined, destDir: string): Promise<BackupManifest> {
  await fs.promises.mkdir(destDir, { recursive: true });
  const encrypted = isEncryptedFile(file);
  if (encrypted && !passphrase) throw Object.assign(new Error('This backup is encrypted: the passphrase is required.'), { status: 400 });
  const input = encrypted ? decryptStream(file, passphrase) : fs.createReadStream(file);
  // Decompression bomb guard: a site compresses far less than this.
  const limit = Math.max(fs.statSync(file).size * MAX_EXPANSION, MIN_EXTRACT_LIMIT);
  let total = 0;
  const cap = new Transform({
    transform(chunk, _enc, cb) {
      total += chunk.length;
      cb(total > limit ? Object.assign(new Error('The backup expands to more than expected: refusing to extract it.'), { status: 400, bomb: true }) : null, chunk);
    },
  });
  // Only plain files and folders: no links (they could point out of the site once it's swapped in).
  // tar hands each entry (a ReadEntry while extracting).
  const filter = (_p: string, entry: any) => entry.type === 'File' || entry.type === 'Directory' || entry.type === 'OldFile';
  try {
    await pipeline(input, zlib.createGunzip(), cap, async (chunks: AsyncIterable<Uint8Array>) => {
      // tar stops at the archive's end mark. What follows is read too: the
      // gzip checksum and the encryption tag are only checked at the very end.
      const it = chunks[Symbol.asyncIterator]();
      const untilEnd = { [Symbol.asyncIterator]: () => ({ next: () => it.next() }) };
      await tar.x({ input: untilEnd, cwd: destDir, strict: true, preservePaths: false, filter });
      while (!(await it.next()).done) { /* to the end */ }
    });
  } catch (e) {
    if (e.bomb) throw e;
    // With a wrong key the "plaintext" is noise: tar fails before GCM can say why.
    throw Object.assign(new Error(encrypted ? 'Wrong passphrase, or the backup is damaged.' : `The backup can't be read: ${e.message}`, { cause: e }), { status: 400 });
  }
  let manifest: BackupManifest;
  try { manifest = JSON.parse(await fs.promises.readFile(path.join(destDir, 'manifest.json'), 'utf8')); } catch {
    throw new Error('The archive has no manifest: it is not a Loopar backup.');
  }
  if (manifest.format !== BACKUP_FORMAT) throw new Error('The archive is not a Loopar backup.');
  if (manifest.version > BACKUP_VERSION) throw new Error(`The backup was made by a newer Loopar (format v${manifest.version}).`);
  const portable = manifest.database?.format === 'loopar';
  const validFile = portable
    ? manifest.database?.file === 'database/loopar'
    : /^database\/database\.(sqlite|mysql\.ndjson|pgdump)$/.test(String(manifest.database?.file));
  if (!DIALECTS.includes(manifest.database?.dialect) || !validFile) {
    throw new Error('The backup manifest is not valid.');
  }
  const dbFile = path.join(destDir, manifest.database.file);
  const sha = !fs.existsSync(dbFile) ? null : portable ? await sha256Folder(dbFile) : await sha256File(dbFile);
  if (sha !== manifest.database.sha256) {
    throw new Error('The database in the backup is damaged (checksum mismatch).');
  }
  return manifest;
}

/** Read only the manifest of a backup (decrypts and extracts to a temp dir). */
export async function inspectBackup({ root = process.cwd(), file, passphrase }: { root?: string; file: string; passphrase?: string | null }) {
  const work = await workDir(root, 'inspect');
  try {
    return await extractBackup(file, passphrase, work);
  } finally {
    await rmrf(work);
  }
}

const CONFIG_FROM_BACKUP = ['secretKey', 'jwtSecret'];

const readJson = (p: string, fallback: Record<string, any> = {}): Record<string, any> => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } };

/**
 * Restore a backup.
 *
 *   mode 'replace' — over the same tenant (in place). Routing (domain, status,
 *                    websites) and the DB connection stay as they are now;
 *                    everything else — data, files, secretKey — comes from
 *                    the backup. A `pre-restore` snapshot is taken first.
 *   mode 'new'     — as a new tenant `target` (SQLite only), turned Off.
 *
 * Options: see RestoreBackupOptions.
 */
/**
 * `restorePortable(dir, { onStep })`: copies a Loopar-format export (`dir`)
 * into a new database of the tenant's engine, shaped by the tenant's
 * entities, and returns that database's db.config — it needs the running
 * tenant, so the core provides it (core-ops startRestoreJob). The tenant's
 * current database is left as it was (db.config.previous.json names it).
 */
export async function restoreBackup({ root = process.cwd(), tenant, file, passphrase, settings, mode = 'replace', target, requireMadeHere = false, restorePortable = null, beforeSwap = async () => {}, afterSwap = async () => {}, onStep = () => {} }: RestoreBackupOptions = {} as RestoreBackupOptions) {
  target = mode === 'new' ? target : tenant;
  if (mode === 'new') {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(String(target || ''))) throw Object.assign(new Error('New tenant name: lowercase letters, numbers and dashes.'), { status: 400 });
    if (fs.existsSync(siteDir(root, target))) throw Object.assign(new Error(`Tenant "${target}" already exists.`), { status: 409 });
  } else if (!fs.existsSync(siteDir(root, tenant))) {
    throw Object.assign(new Error(`Tenant "${tenant}" not found.`), { status: 404 });
  }

  return await withLock(root, target, async () => {
    settings ??= await readSettingsBare(root, tenant);
    const archive = await fetchBackup({ root, tenant, file, settings });
    const work = await workDir(root, `${target}-restore`);
    let safety: CreatedBackup | null = null;
    try {
      onStep('verify');
      const manifest = await extractBackup(archive, passphrase || settings.passphrase, work);
      const dialect = manifest.database.dialect;
      const portable = manifest.database.format === 'loopar';
      if (portable && (mode !== 'replace' || !restorePortable)) {
        throw Object.assign(new Error('This backup is in Loopar\'s format: restore it in place from the Backups page, with the site running.'), { status: 400 });
      }
      if (!portable && requireMadeHere && dialect !== 'sqlite' && !(await madeHere(root, tenant, archive))) {
        throw Object.assign(new Error(`This ${dialect} backup was not made by this server: restore it with \`bun loopar backup restore\` on the server.`), { status: 400 });
      }
      const staged = path.join(work, 'site');
      await fs.promises.mkdir(path.join(staged, 'database'), { recursive: true });
      await fs.promises.mkdir(path.join(staged, 'config'), { recursive: true });

      if (mode === 'replace') {
        const current = dialectOf(readDbConfig(root, target));
        // A native dump only goes back into its own engine; Loopar's format into any.
        if (!portable && current !== dialect) {
          throw new Error(`The backup holds a native ${dialect} database and "${target}" uses ${current}: only a backup in Loopar's format restores across engines.`);
        }
        onStep('safety');
        safety = await createBackup({ root, tenant: target, kind: 'pre-restore', settings, upload: false, prune: true, keep: [file], lock: false, note: `before restoring ${file}` });
      } else if (dialect !== 'sqlite') {
        throw new Error('Restoring as a new tenant supports SQLite tenants only.');
      }

      // config.json: the backup's (secretKey, jwtSecret…) with this server's routing.
      const backupCfg = readJson(path.join(staged, 'config.json'));
      const currentCfg = mode === 'replace' ? readJson(path.join(siteDir(root, target), 'config.json')) : {};
      const restoredAt = new Date().toISOString();
      // Only the tenant's own secrets come from the archive; routing stays this server's.
      const secrets: Record<string, string> = {};
      for (const k of CONFIG_FROM_BACKUP) if (typeof backupCfg[k] === 'string' && backupCfg[k]) secrets[k] = backupCfg[k];
      const cfg: Record<string, unknown> = mode === 'replace'
        ? { ...currentCfg, ...secrets, restoredAt }
        : { ...secrets, domain: `${target}.localhost`, status: 'suspended', sites: {}, restoredAt };
      delete cfg.installToken;
      await fs.promises.writeFile(path.join(staged, 'config.json'), JSON.stringify(cfg, null, 2));

      // The DB connection is this server's in place; a new tenant keeps the backup's (SQLite).
      if (mode === 'replace') {
        const dbCfg = path.join(siteDir(root, target), 'config', 'db.config.json');
        if (fs.existsSync(dbCfg)) await fs.promises.copyFile(dbCfg, path.join(staged, 'config', 'db.config.json'));
      }

      // Loopar's format: the records go into a new database first, while the
      // site still runs on its own; the swap then points the site at it. A
      // failure here changes nothing (the new database is dropped).
      let restoredDb: PortableRestore | null = null;

      if (portable) {
        onStep('database');
        restoredDb = await restorePortable(path.join(work, manifest.database.file), { onStep });
        await fs.promises.writeFile(path.join(staged, 'config', 'db.config.json'), JSON.stringify(restoredDb.config, null, 2));
        const previousDb = path.join(siteDir(root, target), 'config', 'db.config.json');
        if (fs.existsSync(previousDb)) await fs.promises.copyFile(previousDb, path.join(staged, 'config', 'db.config.previous.json'));
      }
      if (!portable && dialect === 'sqlite') {
        await fs.promises.rename(path.join(work, manifest.database.file), path.join(staged, 'database', `${target}.sqlite`));
      }

      onStep('swap');
      await beforeSwap(target);
      let ok = false;
      const previous = path.join(work, 'previous');
      try {
        if (mode === 'replace') await fs.promises.rename(siteDir(root, target), previous);
        try {
          await fs.promises.rename(staged, siteDir(root, target));
          if (!portable && dialect !== 'sqlite') {
            onStep('database');
            await restoreDatabase(root, target, dialect, path.join(work, manifest.database.file));
          }
          // What happened to its apps after the backup still happened (app-history.ts).
          if (mode === 'replace' && fs.existsSync(path.join(previous, 'history'))) {
            await rmrf(path.join(siteDir(root, target), 'history'));
            await fs.promises.cp(path.join(previous, 'history'), path.join(siteDir(root, target), 'history'), { recursive: true });
          }
          // A backup without files only replaced data and config: keep this
          // server's uploads, themes… (everything but what was restored).
          if (mode === 'replace' && !manifest.files?.included) {
            for (const entry of await fs.promises.readdir(previous)) {
              if (['config.json', 'config', 'database', 'sessions', 'history'].includes(entry)) continue;
              await fs.promises.rename(path.join(previous, entry), path.join(siteDir(root, target), entry)).catch(() => {});
            }
          }
          ok = true;
        } catch (e) {
          // Put the previous files back; a server database is rolled back from the safety snapshot.
          if (fs.existsSync(siteDir(root, target))) await fs.promises.rename(siteDir(root, target), path.join(work, 'failed'));
          if (mode === 'replace') await fs.promises.rename(previous, siteDir(root, target));
          if (!portable && dialect !== 'sqlite' && safety) {
            const back = path.join(work, 'rollback');
            const m = await extractBackup(safety.path, settings.passphrase, back);
            await restoreDatabase(root, target, dialect, path.join(back, m.database.file)).catch(() => {});
          }
          throw e;
        }
      } finally {
        await afterSwap(target, ok);
      }
      // The site is now that backup's state: what comes next branches from it.
      if (mode === 'replace') await writeHead(root, target, file);
      return { tenant: target, file, mode, manifest, safety: safety?.file ?? null, restoredAt, ...(restoredDb ? { database: restoredDb.database, previousDatabase: restoredDb.previous } : {}) };
    } finally {
      await rmrf(work);
    }
  });
}
