'use strict';

/**
 * StorageDriver — abstract contract for asset persistence.
 *
 * Implementations: LocalDriver (filesystem), CloudinaryDriver (HTTP API),
 * S3Driver (any S3-compatible bucket: AWS, R2, MinIO…).
 *
 * The contract is intentionally provider-agnostic: callers pass logical
 * metadata (app, visibility) and let each driver translate it into its own
 * physical location (a filesystem path, a Cloudinary folder, an S3 prefix,
 * a R2 object key...). This way the rest of the codebase never has to know
 * which driver is active.
 *
 * Coexistence rule: every file's mirror records the driver that stored it
 * (`storage_driver`). Reads, changes and deletes always go through that
 * **owning** driver, never the currently-active one — that's what makes it
 * safe to switch storages without breaking existing files.
 */
export class StorageDriver {
  /** Folder of the tenant's files when it isn't its name (a storage lent to it: inherited.ts). */
  tenantFolder: string | null = null;

  /**
   * Stable identifier for this driver. Must match the value persisted in
   * `File Manager.storage_driver`. Examples: "local", "cloudinary", "s3".
   * @returns {string}
   */
  get name(): string {
    throw new Error(`${this.constructor.name} must implement 'name' getter`);
  }

  /**
   * Persist a binary buffer.
   *
   * @param {Object} params
   * @param {Buffer} params.buffer - the file contents
   * @param {string} params.originalName - filename as supplied by the user
   * @param {?string} params.app - app context (null = tenant-shared)
   * @param {string} params.visibility - "public" | "private"
   * @param {?string} params.contentType - mime type, when known
   *
   * @returns {Promise<{
   *   externalId: ?string, // provider-side id (Cloudinary public_id, S3 key…). null for LocalDriver.
   *   src: string, // public URL or in-app path (`/assets/...`)
   *   bytes: number,
   *   format: ?string, // canonical extension/format reported by provider
   *   width: ?number,
   *   height: ?number,
   *   storedName: string // final filename used (may differ from originalName after collision-rename)
   * }>}
   */
  async upload(_params: any): Promise<any> {
    throw new Error(`${this.constructor.name} must implement 'upload(params)'`);
  }

  /**
   * Import a remote URL into this driver's storage. Used by the "Web"
   * origin in the file picker: instead of saving the raw URL as a dangling
   * reference, we materialize it into a real asset record.
   *
   * @param {Object} params
   * @param {string} params.url
   * @param {?string} params.app
   * @param {string} params.visibility
   *
   * @returns {Promise<{externalId, src, bytes, format, width, height, storedName, originalName}>}
   */
  async importFromUrl(_params: any): Promise<any> {
    throw new Error(`${this.constructor.name} must implement 'importFromUrl(params)'`);
  }

  /**
   * Delete the underlying asset. Receives both `externalId` (provider id)
   * and the asset record metadata (`{ storedName, app, visibility }`) so
   * filesystem drivers — which have no externalId — can locate the file.
   *
   * Implementations should be idempotent: a missing asset is not an error.
   *
   * @param {Object} params
   * @param {?string} params.externalId
   * @param {string} params.storedName
   * @param {?string} params.app
   * @param {string} params.visibility
   */
  async delete(_params: any): Promise<any> {
    throw new Error(`${this.constructor.name} must implement 'delete(params)'`);
  }

  /**
   * Delete everything under the tenant's own folder (the workspace is gone
   * for good). Returns how many objects went. Only for a storage with a
   * `tenantFolder`: a folder named after the tenant could be another server's.
   */
  async purge(): Promise<number> {
    throw new Error(`${this.constructor.name} can't delete a tenant's folder`);
  }

  /**
   * Resolve the delivery URL for an asset, optionally applying a
   * provider-neutral transform. The transform contract is small on
   * purpose; any field a given driver cannot honor is ignored silently.
   *
   * @param {Object} params
   * @param {?string} params.externalId
   * @param {string} params.src        - the persisted `src` from `file_ref`
   * @param {?Object} params.transform  - { width, height, fit, format, quality }
   *   fit:     "cover" | "contain" | "fill"
   *   format:  "auto" | "webp" | ...
   *   quality: "auto" | number
   * @param {boolean} [params.signed]   - request a signed/time-limited URL (private assets)
   *
   * @returns {string}
   */
  deliveryUrl(_params: any): any {
    throw new Error(`${this.constructor.name} must implement 'deliveryUrl(params)'`);
  }

  /**
   * Whether the URLs this driver hands out stop working after a while
   * (presigned links). Records then keep the file's stable `/assets/...`
   * path, and every read asks the driver for a fresh link.
   */
  get expiringUrls(): boolean {
    return false;
  }

  /**
   * Check that the storage answers and accepts writes ("Test connection").
   * Throws an Error whose message says what is wrong.
   */
  async check(): Promise<void> {}
}

export default StorageDriver;
