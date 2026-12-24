'use strict';

import crypto from 'node:crypto';
import path from 'pathe';
import { S3Client } from 'bun';
import { loopar } from 'loopar';
import { StorageDriver } from './storage-driver.ts';
import { assertSafeUpload, fetchPublicUrl } from './upload-guard.ts';
import { optimizeImage } from './image-optimize.ts';

const THUMBNAIL_SIZE = 400;
const THUMBNAIL_FORMAT = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp' } as const;
// Longest a SigV4 presigned URL may live (7 days).
const MAX_PRESIGN_SECONDS = 7 * 24 * 3600;
// Bun's S3 client has no timeout of its own: an endpoint that accepts the
// connection but never answers would hold the upload request forever.
const S3_TIMEOUT_MS = 30_000;

/**
 * What an S3 error means for whoever configures the storage. Bun's S3Error
 * carries the provider's code (AccessDenied…); the bare message ("an
 * unexpected error has occurred") says nothing on its own.
 */
function explainS3Error(err: any, bucket: string): string {
  const code = String(err?.code || '');
  switch (code) {
    case 'AccessDenied':
      return `Access denied on bucket "${bucket}": the key needs Object Read & Write permission on it.`;
    case 'SignatureDoesNotMatch':
      return 'The Secret Access Key does not match the Access Key ID: paste both again.';
    case 'InvalidAccessKeyId':
      return 'The Access Key ID is not valid at this endpoint.';
    case 'NoSuchBucket':
      return `The bucket "${bucket}" does not exist at this endpoint.`;
    case 'ConnectionRefused':
    case 'ConnectionClosed':
    case 'FailedToOpenSocket':
    case 'UnknownError':
      return 'The endpoint could not be reached: check the Endpoint (and Region) of the S3 Storage.';
    default:
      return code ? `${code}: ${err?.message || 'request failed'}` : String(err?.message || err);
  }
}

function withTimeout<T>(promise: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`S3 storage did not answer (${what}) in ${S3_TIMEOUT_MS / 1000}s — check the endpoint`)), S3_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * S3Driver — persists assets on any S3-compatible bucket (AWS S3, Cloudflare
 * R2, MinIO, Backblaze B2, DigitalOcean Spaces…) through Bun's built-in
 * S3 client. No SDK.
 *
 * Object keys: `{folderRoot}/{tenantId}/{app or "shared"}/{visibility}/{id}/{name}`
 * — the same tree as the Cloudinary driver, plus a short random `{id}` so two
 * uploads with the same name never overwrite each other while the URL keeps
 * the original file name.
 *
 * Delivery: with `public_url` (the bucket's public domain, e.g. an R2 custom
 * domain or https://<bucket>.s3.<region>.amazonaws.com) `src` is a plain,
 * permanent URL. Without it the bucket is treated as private and `src` is a
 * presigned URL valid for 7 days (the S3 maximum); `deliveryUrl({ signed })`
 * mints a fresh one.
 *
 * Previews: images get a 400px thumbnail next to the original
 * (`…/{id}/thumbnails/{name}`), made with Bun.Image like the local driver's;
 * a small `transform` in deliveryUrl resolves to it. Other transforms are
 * ignored (S3 serves files, it doesn't resize them).
 */
export class S3Driver extends StorageDriver {
  #client: S3Client;
  #bucket: string;
  #publicUrl: string | null;
  #folderRoot: string;

  /**
   * Built from the `S3 Storage` Single via its `buildDriver()`.
   *   endpoint   → S3 API endpoint (empty = AWS for the region)
   *   region     → bucket region ("auto" for R2)
   *   bucket     → bucket name
   *   access_key / secret_key → credentials
   *   public_url → public base URL of the bucket (optional)
   *   folder_root → root prefix of every key
   */
  constructor({ endpoint, region, bucket, access_key, secret_key, public_url, folder_root }: Record<string, any> = {}) {
    super();
    if (!bucket || !access_key || !secret_key) {
      throw new Error('S3Driver requires bucket, access_key and secret_key');
    }
    this.#bucket = bucket;
    this.#publicUrl = public_url ? String(public_url).replace(/\/+$/, '') : null;
    this.#folderRoot = folder_root || 'loopar';
    this.#client = new S3Client({
      bucket,
      accessKeyId: access_key,
      secretAccessKey: secret_key,
      ...(endpoint ? { endpoint } : {}),
      ...(region ? { region } : {}),
    });
  }

  get name() {
    return 's3';
  }

  /** Without a public URL the bucket is private: its links are presigned and expire. */
  get expiringUrls() {
    return !this.#publicUrl;
  }

  /**
   * Run one S3 call: bounded in time, and a failure becomes a 422 that says
   * what to fix (not 502: behind Cloudflare a 502 is replaced by its own page
   * and the reason never reaches the toast). The core log gets the code too.
   */
  async #call<T>(what: string, promise: Promise<T>): Promise<T> {
    try {
      return await withTimeout(promise, what);
    } catch (err) {
      const message = explainS3Error(err, this.#bucket);
      console.error(`[S3Driver] ${what} failed — ${err?.code || err?.name || 'Error'}: ${err?.message || err}`);
      return loopar.throw({ status: 422, code: 'S3_STORAGE_ERROR', title: 'S3 storage', message });
    }
  }

  /** Writes and deletes a probe object under the folder root ("Test connection"). */
  async check() {
    const key = `${this.#folderRoot}/.loopar-check`;
    await this.#call('write test', this.#client.write(key, 'ok', { type: 'text/plain' }));
    await this.#call('delete test', this.#client.delete(key));
  }

  #folder({ app, visibility }) {
    const tenantId = this.tenantFolder || loopar.tenantId || 'default';
    const appSeg = app && app.length > 0 ? app : 'shared';
    return `${this.#folderRoot}/${tenantId}/${appSeg}/${visibility || 'public'}`;
  }

  /** Public URL of a key, or a presigned GET when the bucket has none. */
  #urlFor(key: string, expiresIn = MAX_PRESIGN_SECONDS) {
    if (this.#publicUrl) return `${this.#publicUrl}/${key.split('/').map(encodeURIComponent).join('/')}`;
    return this.#client.presign(key, { expiresIn, method: 'GET' });
  }

  /** The object key behind a `src` this driver produced. */
  #keyOf(src: string) {
    const url = new URL(src);
    let key = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    // Path-style presigned URLs (endpoint/bucket/key) carry the bucket first.
    if (!this.#publicUrl && key.startsWith(`${this.#bucket}/`)) key = key.slice(this.#bucket.length + 1);
    return key;
  }

  async upload({ buffer, originalName, app, visibility, contentType }) {
    if (!buffer || !Buffer.isBuffer(buffer)) {
      throw new Error('S3Driver.upload: buffer is required');
    }
    assertSafeUpload(originalName, contentType);

    const name = String(originalName || `file_${Date.now()}`).normalize('NFKC').replace(/[\\/]/g, '_').trim();
    const dir = `${this.#folder({ app, visibility })}/${crypto.randomBytes(5).toString('hex')}`;
    const key = `${dir}/${name}`;
    const type = contentType || 'application/octet-stream';

    await this.#call(`upload ${key}`, this.#client.write(key, buffer, { type }));

    const format = THUMBNAIL_FORMAT[path.extname(name).slice(1).toLowerCase()];
    if (format && type.startsWith('image/')) {
      try {
        const thumb = await new Bun.Image(buffer)
          .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, { fit: 'inside', withoutEnlargement: true })[format]()
          .bytes();
        await withTimeout(this.#client.write(`${dir}/thumbnails/${name}`, thumb, { type }), 'thumbnail');
      } catch (err) {
        console.warn('[S3Driver] thumbnail generation failed:', err?.message || err);
      }
    }

    return {
      externalId: key,
      src: this.#urlFor(key),
      bytes: buffer.length,
      format: path.extname(name).slice(1).toLowerCase() || null,
      width: null,
      height: null,
      storedName: originalName,
    };
  }

  async importFromUrl({ url, app, visibility }) {
    // SSRF guard: only http(s) to a public host — every redirect hop included.
    const res = await fetchPublicUrl(url);
    if (!res.ok) throw new Error(`S3Driver.importFromUrl: ${res.status} ${res.statusText} for ${url}`);
    const buffer = Buffer.from(await res.arrayBuffer());

    let originalName;
    try {
      const last = new URL(url).pathname.split('/').filter(Boolean).pop();
      originalName = last ? decodeURIComponent(last) : `import_${Date.now()}`;
    } catch {
      originalName = `import_${Date.now()}`;
    }

    const result = await this.upload({
      buffer: await optimizeImage(buffer, originalName),
      originalName,
      app,
      visibility,
      contentType: res.headers.get('content-type') || null,
    });
    return { ...result, originalName };
  }

  async delete({ externalId }) {
    if (!externalId) return;
    const dir = path.dirname(externalId);
    const name = path.basename(externalId);
    for (const key of [externalId, `${dir}/thumbnails/${name}`]) {
      try {
        await this.#call(`delete ${key}`, this.#client.delete(key));
      } catch (err) {
        // The thumbnail may not exist; the original must go.
        if (key === externalId) throw err;
      }
    }
  }

  async purge() {
    if (!this.tenantFolder) throw new Error('S3Driver.purge: this storage has no folder of its own for the tenant');
    const prefix = `${this.#folderRoot}/${this.tenantFolder}/`;
    let removed = 0;
    // Always the first page: what it lists is deleted before asking again.
    for (;;) {
      const page = await this.#call(`list ${prefix}`, this.#client.list({ prefix, maxKeys: 1000 }));
      const keys = (page?.contents || []).map((o) => o.key).filter((k) => k?.startsWith(prefix));
      if (!keys.length) return removed;
      for (let i = 0; i < keys.length; i += 20) {
        await Promise.all(keys.slice(i, i + 20).map((key) => this.#call(`delete ${key}`, this.#client.delete(key))));
      }
      removed += keys.length;
    }
  }

  deliveryUrl({ src, externalId, transform, signed }: { src?: string; externalId?: string; transform?: any; signed?: boolean }) {
    if (!src && !externalId) return src;
    let key = externalId || null;
    try { key ??= this.#keyOf(src); } catch { return src; }

    const small = transform && (transform.width || transform.height)
      && Math.max(Number(transform.width) || 0, Number(transform.height) || 0) <= THUMBNAIL_SIZE
      && THUMBNAIL_FORMAT[path.extname(key).slice(1).toLowerCase()];
    if (small) key = `${path.dirname(key)}/thumbnails/${path.basename(key)}`;

    if (signed) return this.#client.presign(key, { expiresIn: 3600, method: 'GET' });
    return small || !this.#publicUrl ? this.#urlFor(key) : src;
  }
}

export default S3Driver;
