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
