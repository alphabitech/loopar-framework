/** Smallest body worth compressing (bytes). */
export const COMPRESS_MIN = 1024;

/** Text-like content that compresses well (images, video, archives don't). */
export function compressible(type: string | undefined | null): boolean {
  if (!type) return false;
  const base = type.split(';')[0].trim().toLowerCase();
  return base.startsWith('text/') || base.endsWith('+json') || base.endsWith('+xml')
    || base === 'application/json' || base === 'application/javascript' || base === 'application/xml'
    || base === 'image/svg+xml' || base === 'application/wasm' || base === 'application/manifest+json';
}

/** The encoding to answer with, from Accept-Encoding: zstd, then gzip. */
export function pickEncoding(acceptEncoding: string | undefined): 'zstd' | 'gzip' | null {
  const accepted = (acceptEncoding || '').toLowerCase();
  if (/\bzstd\b/.test(accepted)) return 'zstd';
  if (/\bgzip\b/.test(accepted)) return 'gzip';
  return null;
}

/** Compress a body with Bun's native codecs. */
export function encodeBody(data: Uint8Array, encoding: 'zstd' | 'gzip'): Uint8Array<ArrayBuffer> {
  const bytes = data as Uint8Array<ArrayBuffer>;
  return (encoding === 'zstd' ? Bun.zstdCompressSync(bytes, { level: 3 }) : Bun.gzipSync(bytes, { level: 6 })) as Uint8Array<ArrayBuffer>;
}

/*
 * Compressed files, kept: a text file on disk (an SVG, a theme CSS) is
 * compressed the first time each encoding is asked for and answered from
 * memory after that. The key carries size and mtime, so a changed file is
 * compressed again; the oldest entries go first past FILE_CACHE_MAX.
 */
const FILE_CACHE_MAX = 32 * 1024 * 1024;
const fileCache = new Map<string, Uint8Array<ArrayBuffer>>();
let fileCacheBytes = 0;

/** `path` compressed with `encoding` (`stamp`: size + mtime of the file read). */
export async function encodedFile(path: string, stamp: string, encoding: 'zstd' | 'gzip'): Promise<Uint8Array<ArrayBuffer>> {
  const key = `${encoding}|${stamp}|${path}`;
  const hit = fileCache.get(key);
  if (hit) {
    fileCache.delete(key); fileCache.set(key, hit);   // most recently used last
    return hit;
  }
  const bytes = encodeBody(await Bun.file(path).bytes(), encoding);
  if (bytes.length <= FILE_CACHE_MAX / 8) {
    for (const [old, value] of fileCache) {
      if (fileCacheBytes + bytes.length <= FILE_CACHE_MAX) break;
      fileCache.delete(old);
      fileCacheBytes -= value.length;
    }
    fileCache.set(key, bytes);
    fileCacheBytes += bytes.length;
  }
  return bytes;
}
