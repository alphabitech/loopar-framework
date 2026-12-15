import { EventEmitter } from 'node:events';
import { stat } from 'node:fs/promises';
import type { Stats } from 'node:fs';
import { basename } from 'pathe';
import type { CookieOptions } from '../../types.ts';
import type { HttpRequest } from './request.ts';
import { serializeCookie } from './cookies.ts';
import { mimeOf, mimeOfPath, withCharset } from './mime.ts';
import { COMPRESS_MIN, compressible, encodeBody, encodedFile, pickEncoding } from './compress.ts';

/** How a file is cached by the browser (sendFile, serveStatic). */
export interface FileOptions {
  /** max-age: milliseconds, or '1y' / '1d' / '1h'. */
  maxAge?: number | string;
  immutable?: boolean;
}

/** Files above this are streamed as they are, never compressed in memory. */
const COMPRESS_FILE_MAX = 1024 * 1024;

const DURATIONS: Record<string, number> = { s: 1e3, m: 6e4, h: 36e5, d: 864e5, y: 31536e6 };
const toMs = (value: number | string | undefined) => {
  if (typeof value === 'number') return value;
  const m = /^(\d+)\s*([smhdy])$/.exec(String(value ?? '').trim());
  return m ? Number(m[1]) * DURATIONS[m[2]] : 0;
};

/** Percent-encode what a Location header can't carry, keeping what is already encoded. */
const encodeUrl = (url: string) =>
  url.replace(/%(?![0-9A-Fa-f]{2})|[^\x21\x23-\x3B\x3D\x3F-\x5F\x61-\x7A\x7C\x7E]+/g, (m) => {
    if (m === '%') return '%25';
    try { return encodeURI(m); } catch { return ''; }
  });

/** Content-Disposition with an ASCII fallback and the UTF-8 name (RFC 6266). */
export function contentDisposition(type: 'attachment' | 'inline', filename?: string): string {
  if (!filename) return type;
  const ascii = filename.replace(/[^\x20-\x7e]/g, '?').replace(/["\\]/g, '\\$&');
  const header = `${type}; filename="${ascii}"`;
  return /^[\x20-\x7e]*$/.test(filename) ? header : `${header}; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

type Body = string | Uint8Array | Blob | null;
type Hook = () => void | Promise<void>;

/**
 * An HTTP response built by the pipeline and handed to Bun as a Response.
 * Same surface the router and controllers used (status/set/send/json/
 * redirect/cookie/sendFile…); `done` resolves with the Response once the
 * body is set. Emits 'finish' when sent and 'close' when the client left
 * first (the Debugger listens to both).
 */
export class HttpResponse extends EventEmitter {
  statusCode = 200;
  /** True once a body was given: headers can no longer change what is sent. */
  headersSent = false;
  /** True once the Response was handed to Bun. */
  writableFinished = false;
  /** The Response, once the body is set. */
  readonly done: Promise<Response>;

  readonly #req: HttpRequest;
  /** Compress text bodies (production). */
  readonly #compress: boolean;
  readonly #headers = new Map<string, string | string[]>();
  readonly #beforeSend: Hook[] = [];
  #resolve!: (response: Response) => void;

  constructor(req: HttpRequest, { compress = false } = {}) {
    super();
    this.#req = req;
    this.#compress = compress;
    this.done = new Promise((resolve) => { this.#resolve = resolve; });
    req.raw.signal?.addEventListener('abort', () => {
      if (!this.writableFinished) this.emit('close');
    }, { once: true });
  }

  /** Run before the response is built (sessions save here and may set a cookie). */
  beforeSend(hook: Hook) {
    this.#beforeSend.push(hook);
  }

  // ─── Headers ──────────────────────────────────────────────────────────────

  status(code: number) {
    this.statusCode = code;
    return this;
  }

  setHeader(name: string, value: string | number | string[]) {
    this.#headers.set(name.toLowerCase(), Array.isArray(value) ? value.map(String) : String(value));
    return this;
  }

  getHeader(name: string): string | string[] | undefined {
    return this.#headers.get(name.toLowerCase());
  }

  getHeaders(): Record<string, string | string[]> {
    return Object.fromEntries(this.#headers);
  }

  hasHeader(name: string) {
    return this.#headers.has(name.toLowerCase());
  }

  removeHeader(name: string) {
    this.#headers.delete(name.toLowerCase());
  }

  /** Add a value to a header (Set-Cookie keeps one entry per value). */
  append(name: string, value: string | string[]) {
    const key = name.toLowerCase();
    const prev = this.#headers.get(key);
    const values = ([] as string[]).concat(prev ?? [], value);
    this.#headers.set(key, key === 'set-cookie' ? values : values.join(', '));
    return this;
  }

  /** One header or several ({ name: value }); Content-Type gets its charset. */
  set(field: string | Record<string, string | number | string[]>, value?: string | number | string[]) {
    if (typeof field === 'object') {
      for (const [name, v] of Object.entries(field)) this.set(name, v);
      return this;
    }
    if (field.toLowerCase() === 'content-type' && typeof value === 'string') value = withCharset(value);
    return this.setHeader(field, value ?? '');
  }

  header(field: string | Record<string, string>, value?: string) {
    return this.set(field, value);
  }

  /** Content-Type from a full type ('text/plain') or a short name ('json', 'xml'). */
  type(type: string) {
    return this.set('Content-Type', type.includes('/') ? type : (mimeOf(type) ?? 'application/octet-stream'));
  }

  vary(field: string) {
    const current = String(this.getHeader('vary') ?? '');
    if (!current.split(/\s*,\s*/).some((f) => f.toLowerCase() === field.toLowerCase())) {
      this.setHeader('Vary', current ? `${current}, ${field}` : field);
    }
    return this;
  }

  cookie(name: string, value: unknown, options: CookieOptions = {}) {
    const text = typeof value === 'object' && value !== null ? `j:${JSON.stringify(value)}` : String(value ?? '');
    return this.append('Set-Cookie', serializeCookie(name, text, options));
  }

  clearCookie(name: string, options: CookieOptions = {}) {
    const { maxAge: _ignored, ...rest } = options;
    return this.cookie(name, '', { path: '/', ...rest, expires: new Date(1) });
  }

  attachment(filename?: string) {
    if (filename) this.type(mimeOfPath(filename));
    return this.setHeader('Content-Disposition', contentDisposition('attachment', filename ? basename(filename) : undefined));
  }

  // ─── Bodies ───────────────────────────────────────────────────────────────

  /** Redirect: `redirect(url)` (302) or `redirect(status, url)`. */
  redirect(statusOrUrl: number | string, maybeUrl?: string) {
    const status = typeof statusOrUrl === 'number' ? statusOrUrl : 302;
    let url = typeof statusOrUrl === 'number' ? String(maybeUrl ?? '/') : statusOrUrl;
    if (url === 'back') url = this.#req.get('referer') || '/';
    const location = encodeUrl(url);
    this.status(status).setHeader('Location', location);
    this.set('Content-Type', 'text/plain');
    return this.send(`Found. Redirecting to ${location}`);
  }

  json(body?: unknown) {
    if (!this.hasHeader('content-type')) this.setHeader('Content-Type', 'application/json; charset=utf-8');
    return this.send(JSON.stringify(body ?? null));
  }

  /** Strings as HTML (unless a type was set), objects as JSON, bytes as binary. */
  send(body?: unknown) {
    if (body !== null && typeof body === 'object' && !(body instanceof Uint8Array) && !(body instanceof Blob)) {
      return this.json(body);
    }
    if (typeof body === 'string' || typeof body === 'number' || typeof body === 'boolean') {
      if (!this.hasHeader('content-type')) this.setHeader('Content-Type', 'text/html; charset=utf-8');
      this.#finish(String(body), true);
    } else if (body instanceof Uint8Array) {
      if (!this.hasHeader('content-type')) this.setHeader('Content-Type', 'application/octet-stream');
      this.#finish(body, true);
    } else {
      this.#finish((body as Blob | undefined) ?? null, true);
    }
    return this;
  }

  /** End with this body as it is (no type, ETag or compression added). */
  end(body?: string | Uint8Array | null) {
    this.#finish(body ?? null, false);
    return this;
  }

  /**
   * Send a file from disk. Without a callback a missing file answers 404;
   * with one, the callback gets the error and the response is left open.
   */
  sendFile(path: string, options?: FileOptions | ((err?: Error) => void), callback?: (err?: Error) => void) {
    if (typeof options === 'function') { callback = options; options = {}; }
    const done = callback;
    stat(path).then((info) => {
      if (!info.isFile()) throw Object.assign(new Error(`Not a file: ${path}`), { code: 'EISDIR', status: 404 });
      this.serveFile(path, info, options as FileOptions);
      done?.();
    }).catch((err) => {
      if (this.headersSent) return;
      if (done) return done(Object.assign(err, { status: 404 }));
      this.status(404).set('Content-Type', 'text/plain').send('Not found');
    });
  }

  /** sendFile as a download, under `filename`. */
  download(path: string, filename?: string, callback?: (err?: Error) => void) {
    this.setHeader('Content-Disposition', contentDisposition('attachment', filename || basename(path)));
    this.sendFile(path, {}, callback);
  }

  /**
   * A file already stat'ed: validators (ETag, Last-Modified → 304), cache
   * policy, byte ranges (206) and, for small text files, compression.
   */
  serveFile(path: string, info: Stats, options: FileOptions = {}) {
    const size = info.size;
    const mtime = Math.floor(info.mtimeMs / 1000) * 1000;
    const etag = `W/"${size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    if (!this.hasHeader('content-type')) this.set('Content-Type', mimeOfPath(path));
    if (!this.hasHeader('cache-control')) {
      const maxAge = Math.floor(toMs(options.maxAge) / 1000);
      this.setHeader('Cache-Control', `public, max-age=${maxAge}${options.immutable ? ', immutable' : ''}`);
    }
    this.setHeader('Last-Modified', new Date(mtime).toUTCString());
    this.setHeader('ETag', etag);
    this.setHeader('Accept-Ranges', 'bytes');

    const req = this.#req;
    const noneMatch = req.headers['if-none-match'];
    const modifiedSince = req.headers['if-modified-since'];
    const fresh = noneMatch
      ? noneMatch.split(/\s*,\s*/).some((t) => t === etag || t === '*' || t.replace(/^W\//, '') === etag.slice(2))
      : !!modifiedSince && Date.parse(modifiedSince) >= mtime;
    if (fresh) {
      this.status(304);
      return this.#finish(null, false);
    }

    const file = Bun.file(path);
    const range = req.headers.range;
    if (range && this.statusCode === 200) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m && (m[1] || m[2])) {
        let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
        let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
        if (start > end || start >= size) {
          this.status(416).setHeader('Content-Range', `bytes */${size}`);
          return this.#finish(null, false);
        }
        this.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
        this.setHeader('Content-Length', end - start + 1);
        return this.#finish(file.slice(start, end + 1), false);
      }
    }

    const type = String(this.getHeader('content-type') ?? '');
    const encoding = this.#compress && size >= COMPRESS_MIN && size <= COMPRESS_FILE_MAX && compressible(type)
      ? pickEncoding(req.headers['accept-encoding']) : null;
    if (encoding && req.method !== 'HEAD') {
      this.headersSent = true;
      encodedFile(path, `${size}-${info.mtimeMs}`, encoding).then((bytes) => {
        this.setHeader('Content-Encoding', encoding);
        this.vary('Accept-Encoding');
        this.headersSent = false;
        this.#finish(bytes, false);
      }, () => {
        this.headersSent = false;
        this.status(404).set('Content-Type', 'text/plain').send('Not found');
      });
      return;
    }
    this.setHeader('Content-Length', size);
    this.#finish(file, false);
  }

  // ─── Building the Response ────────────────────────────────────────────────

  #finish(body: Body, dynamic: boolean) {
    if (this.headersSent) {
      console.warn(`[http] response already sent: ${this.#req.method} ${this.#req.originalUrl}`);
      return;
    }
    this.headersSent = true;
    if (this.#beforeSend.length) {
      const hooks = this.#beforeSend.splice(0);
      (async () => {
        for (const hook of hooks) {
          try { await hook(); } catch (err) { console.error('[http] beforeSend hook failed:', err); }
        }
        this.#build(body, dynamic);
      })();
      return;
    }
    this.#build(body, dynamic);
  }

  #build(body: Body, dynamic: boolean) {
    const req = this.#req;
    const status = this.statusCode;
    const empty = status === 204 || status === 304 || (status >= 100 && status < 200);
    let payload: Body = empty ? null : body;

    if (empty) {
      this.removeHeader('content-type');
      this.removeHeader('content-length');
    } else if (dynamic && payload !== null && !(payload instanceof Blob)) {
      let bytes = typeof payload === 'string' ? Buffer.from(payload) : payload;

      // Weak ETag over the body: a revalidation with the same content gets a 304.
      if ((req.method === 'GET' || req.method === 'HEAD') && status >= 200 && status < 300 && !this.hasHeader('etag')) {
        const etag = `W/"${bytes.length.toString(16)}-${Bun.hash(bytes).toString(36)}"`;
        this.setHeader('ETag', etag);
        const noneMatch = req.headers['if-none-match'];
        if (noneMatch && noneMatch.split(/\s*,\s*/).includes(etag)) {
          this.statusCode = 304;
          this.removeHeader('content-type');
          this.removeHeader('content-length');
          return this.#deliver(null);
        }
      }

      const encoding = this.#compress && bytes.length >= COMPRESS_MIN && !this.hasHeader('content-encoding')
        && compressible(String(this.getHeader('content-type') ?? ''))
        && !/no-transform/i.test(String(this.getHeader('cache-control') ?? ''))
        ? pickEncoding(req.headers['accept-encoding']) : null;
      if (encoding) {
        bytes = encodeBody(bytes, encoding);
        this.setHeader('Content-Encoding', encoding);
        this.vary('Accept-Encoding');
      }
      this.setHeader('Content-Length', bytes.length);
      payload = bytes;
    } else if (payload !== null && !(payload instanceof Blob) && !this.hasHeader('content-length')) {
      this.setHeader('Content-Length', typeof payload === 'string' ? Buffer.byteLength(payload) : payload.length);
    }

    this.#deliver(req.method === 'HEAD' ? null : payload);
  }

  #deliver(payload: Body) {
    const headers = new Headers();
    for (const [name, value] of this.#headers) {
      if (Array.isArray(value)) for (const v of value) headers.append(name, v);
      else headers.set(name, value);
    }
    this.#resolve(new Response(payload as BodyInit | null, { status: this.statusCode, headers }));
    this.writableFinished = true;
    queueMicrotask(() => this.emit('finish'));
  }
}
