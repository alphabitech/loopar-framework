import type { Handler } from './app.ts';
import type { UploadedFile } from './request.ts';

export interface BodyLimits {
  /** Bytes of a JSON or urlencoded body. */
  body: number;
  /** Bytes of one uploaded file. */
  fileSize: number;
  /** Files in one request. */
  files: number;
  /** Bytes of one non-file field of a multipart request. */
  fieldSize: number;
}

/** A request the client got wrong (answered with its status). */
const clientError = (status: number, message: string) =>
  Object.assign(new Error(message), { status, code: status, title: status === 413 ? 'Payload Too Large' : 'Bad Request', expose: true });

/** Deepest key nesting accepted from a form (a[b][c]…). */
const MAX_DEPTH = 8;

/**
 * Put a form value under its key, nesting bracket keys the way forms send
 * them: `a[b]=1` → { a: { b: 1 } }, `a[]=1&a[]=2` → { a: [1, 2] }, a
 * repeated plain key becomes an array.
 */
export function assignField(target: Record<string, any>, key: string, value: unknown) {
  const open = key.indexOf('[');
  const parts = open > 0 && key.endsWith(']')
    ? [key.slice(0, open), ...key.slice(open + 1, -1).split('][')]
    : [key];
  if (parts.length > MAX_DEPTH || parts.some((p) => p === '__proto__' || p === 'constructor' || p === 'prototype')) return;

  let node: any = target;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const last = i === parts.length - 1;
    if (last) {
      if (part === '' && Array.isArray(node)) node.push(value);
      else if (parts.length === 1 && Object.hasOwn(node, part)) node[part] = [].concat(node[part], value as never);
      else node[part] = value;
      return;
    }
    const nextIsList = parts[i + 1] === '';
    if (part === '' && Array.isArray(node)) {
      const child = nextIsList ? [] : {};
      node.push(child);
      node = child;
      continue;
    }
    if (node[part] === null || typeof node[part] !== 'object') node[part] = nextIsList ? [] : {};
    node = node[part];
  }
}

/** Read the body as bytes, refusing more than `limit`. */
async function readBytes(request: Request, limit: number): Promise<Buffer> {
  const declared = Number(request.headers.get('content-length'));
  if (declared > limit) throw clientError(413, 'Request body too large');
  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.length > limit) throw clientError(413, 'Request body too large');
  return bytes;
}

/**
 * Body of POST/PUT/PATCH/DELETE requests: JSON (also `application/*+json`,
 * keeping the raw bytes for webhook signatures), urlencoded forms and
 * multipart uploads (fields in `req.body`, files in `req.files`). Other
 * types leave the body unread.
 */
export function bodyParser(limits: BodyLimits): Handler {
  return async (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.raw.bodyUsed) return next();
    const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!type) return next();

    try {
      if (type === 'application/json' || (type.startsWith('application/') && type.endsWith('+json'))) {
        const bytes = await readBytes(req.raw, limits.body);
        req.rawBody = bytes;
        try {
          req.body = bytes.length ? JSON.parse(bytes.toString('utf8')) : {};
        } catch {
          throw clientError(400, 'The request body is not valid JSON');
        }
      } else if (type === 'application/x-www-form-urlencoded') {
        const bytes = await readBytes(req.raw, limits.body);
        const body: Record<string, any> = {};
        for (const [key, value] of new URLSearchParams(bytes.toString('utf8'))) assignField(body, key, value);
        req.body = body;
      } else if (type === 'multipart/form-data') {
        const declared = Number(req.headers['content-length']);
        if (declared > limits.fileSize * limits.files + limits.fieldSize) throw clientError(413, 'Request body too large');
        let form: FormData;
        try {
          form = await req.raw.formData();
        } catch {
          throw clientError(400, 'The multipart body could not be read');
        }
        const body: Record<string, any> = {};
        const files: UploadedFile[] = [];
        for (const [name, value] of form) {
          if (typeof value === 'string') {
            if (value.length > limits.fieldSize) throw clientError(413, `Field "${name}" is too large`);
            assignField(body, name, value);
            continue;
          }
          // An empty file input sends a part without a name: not a file.
          if (!value.name) continue;
          if (files.length >= limits.files) throw clientError(413, `Too many files (at most ${limits.files})`);
          if (value.size > limits.fileSize) {
            throw clientError(413, `"${value.name}" is larger than ${Math.round(limits.fileSize / 1024 / 1024)} MB`);
          }
          files.push({
            fieldname: name,
            originalname: value.name,
            encoding: '7bit',
            mimetype: value.type || 'application/octet-stream',
            size: value.size,
            buffer: Buffer.from(await value.arrayBuffer()),
          });
        }
        req.body = body;
        req.files = files;
      }
    } catch (err) {
      return next(err);
    }
    next();
  };
}
