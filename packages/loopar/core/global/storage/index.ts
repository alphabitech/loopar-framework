'use strict';

import { StorageDriver } from './storage-driver.ts';
import { LocalDriver } from './local-driver.ts';
import { CloudinaryDriver } from './cloudinary-driver.ts';
import { S3Driver } from './s3-driver.ts';

/** The thumbnail every stored file previews with (File Manager, pickers). */
export const PREVIEW_TRANSFORM = { width: 200, height: 200, fit: 'cover', format: 'auto', quality: 'auto' };

/**
 * StorageManager — the storages of a workspace, exposed as `loopar.storage`.
 *
 * Every configured storage is registered, not only the active one: each
 * file's mirror (`{name}.meta.json`) records the storage that holds it
 * (`storage_driver`), and the file is always read, changed and deleted
 * there. The active storage only decides where new uploads go.
 *
 *   - `active`: the driver new uploads go through (local when none).
 *   - `for(name)`: the driver that holds a file; throws when that storage
 *     is no longer configured — nothing may act on a file through another one.
 *   - `get(name)`: the same, or null (read paths that must not fail).
 *   - `urlsOf(meta)`: fresh delivery URLs of a stored file.
 *   - `replace(drivers, active)`: the whole set at once (`Loopar.#bootstrapStorage`),
 *     so a request never sees it half rebuilt.
 *
 * `local` is always there: the fallback for uploads and private files.
 */
export class StorageManager {
  #drivers = new Map<string, StorageDriver>([['local', new LocalDriver()]]);
  #activeDriverName = 'local';

  /** Driver names currently registered. */
  get registered() {
    return Array.from(this.#drivers.keys());
  }

  /** The driver new uploads go through. */
  get active() {
    return this.#drivers.get(this.#activeDriverName) || this.#drivers.get('local');
  }

  /** The driver named `name` (empty = local), or null when it isn't configured. */
  get(name?: string | null) {
    return this.#drivers.get(name || 'local') || null;
  }

  /** The driver that holds a file. Throws when that storage isn't configured. */
  for(name?: string | null) {
    const driver = this.get(name);
    if (!driver) {
      throw new Error(`The storage "${name}" that holds this file is not configured: set it up again to reach the file.`);
    }
    return driver;
  }

  /**
   * Replace the registered drivers (local stays) and choose the active one.
   * An `active` that isn't among them leaves uploads on local.
   */
  replace(drivers: StorageDriver[], active?: string | null) {
    const next = new Map<string, StorageDriver>([['local', this.#drivers.get('local')]]);
    for (const driver of drivers) {
      if (!(driver instanceof StorageDriver)) throw new Error('StorageManager.replace: drivers must extend StorageDriver');
      next.set(driver.name, driver);
    }
    this.#drivers = next;
    this.#activeDriverName = active && next.has(active) ? active : 'local';
  }

  /**
   * Delivery URLs of a stored file, from its mirror. Presigned links expire,
   * so the storage that holds the file mints them at read time; a file whose
   * storage is gone (or a referenced URL) keeps what the mirror says.
   */
  urlsOf(meta: { storage_driver?: string; external_id?: string; src?: string; previewSrc?: string }) {
    const driver = meta?.storage_driver && meta.storage_driver !== 'local' ? this.get(meta.storage_driver) : null;
    if (!driver || !meta.src) return { src: meta?.src, previewSrc: meta?.previewSrc || meta?.src };
    const at = { src: meta.src, externalId: meta.external_id };
    return {
      src: driver.deliveryUrl(at),
      previewSrc: driver.deliveryUrl({ ...at, transform: PREVIEW_TRANSFORM }),
    };
  }
}

export { StorageDriver, LocalDriver, CloudinaryDriver, S3Driver };
export default StorageManager;
