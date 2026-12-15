/**
 * A kept response answered ready-made (the page cache, core/server/page-cache.ts):
 * its weak ETag and each compressed variant are computed the first time they
 * are needed and reused after that, so a hit costs no hashing or compression.
 */
import { COMPRESS_MIN, compressible, encodeBody, pickEncoding } from './compress.ts';
import type { HttpRequest } from './request.ts';
import type { HttpResponse } from './response.ts';

export interface CachedEntry {
  status: number;
  type?: string | string[] | null;
  body: string | Uint8Array;
  /** Bytes the entry takes in memory (grows with each variant). */
  bytes: number;
  raw?: Uint8Array;
  etag?: string;
  variants?: Partial<Record<'zstd' | 'gzip', Uint8Array>>;
}

/** The entry's body as bytes, and its weak ETag (the same as a fresh response's, see response.ts). */
function rawOf(entry: CachedEntry) {
  if (!entry.raw) {
    entry.raw = typeof entry.body === 'string' ? Buffer.from(entry.body) : entry.body;
    entry.etag = `W/"${entry.raw.length.toString(16)}-${Bun.hash(entry.raw).toString(36)}"`;
  }
  return entry.raw;
}

/** The entry's bytes in `encoding`, compressed the first time (`onGrow` gets the added bytes). */
function variantOf(entry: CachedEntry, encoding: 'zstd' | 'gzip' | null, onGrow?: (bytes: number) => void) {
  const raw = rawOf(entry);
  if (!encoding) return raw;
  entry.variants ??= {};
  let bytes = entry.variants[encoding];
  if (!bytes) {
    bytes = entry.variants[encoding] = encodeBody(raw, encoding);
    entry.bytes += bytes.length;
    onGrow?.(bytes.length);
  }
  return bytes;
}

/**
 * Answer with a kept response: 304 when the client already has it (ETag),
 * else the body in the best encoding it accepts, sent as it is.
 */
export function answerCached(entry: CachedEntry, req: HttpRequest, res: HttpResponse, onGrow?: (bytes: number) => void) {
  const type = Array.isArray(entry.type) ? entry.type[0] : entry.type;
  if (type) res.type(type);
  const raw = rawOf(entry);
  res.setHeader('ETag', entry.etag!);
  const noneMatch = req.headers['if-none-match'];
  if (noneMatch && String(noneMatch).split(/\s*,\s*/).includes(entry.etag!)) return res.status(304).end(null);
  const encoding = raw.length >= COMPRESS_MIN && compressible(type) ? pickEncoding(req.headers['accept-encoding']) : null;
  if (encoding) {
    res.setHeader('Content-Encoding', encoding);
    res.vary('Accept-Encoding');
  }
  return res.status(entry.status).end(variantOf(entry, encoding, onGrow));
}
