/**
 * Content types by extension, for `res.type('json')`, attachments and files
 * whose type Bun can't tell. Bun.file(path).type answers the rest.
 */
const TYPES: Record<string, string> = {
  html: 'text/html', htm: 'text/html', txt: 'text/plain', text: 'text/plain', css: 'text/css',
  csv: 'text/csv', xml: 'application/xml', js: 'text/javascript', mjs: 'text/javascript',
  json: 'application/json', map: 'application/json', webmanifest: 'application/manifest+json',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  pdf: 'application/pdf', zip: 'application/zip', gz: 'application/gzip', tgz: 'application/gzip',
  tar: 'application/x-tar', wasm: 'application/wasm', mp4: 'video/mp4', webm: 'video/webm',
  mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
  sql: 'application/sql', sqlite: 'application/vnd.sqlite3', bin: 'application/octet-stream',
};

/** Content type of a short name ('json', 'html') or an extension ('.png'). */
export function mimeOf(nameOrExt: string): string | null {
  const key = nameOrExt.replace(/^.*\./, '').toLowerCase();
  return TYPES[key] ?? null;
}

/** Content type of a file path: by extension, then what Bun guesses. */
export function mimeOfPath(path: string): string {
  const dot = path.lastIndexOf('.');
  const byExt = dot > path.lastIndexOf('/') ? mimeOf(path.slice(dot + 1)) : null;
  if (byExt) return byExt;
  const guessed = Bun.file(path).type;
  return guessed ? guessed.split(';')[0] : 'application/octet-stream';
}

/** Adds `charset=utf-8` to text types that don't say a charset. */
export function withCharset(type: string): string {
  if (/;\s*charset=/i.test(type)) return type;
  const base = type.split(';')[0].trim().toLowerCase();
  const textual = base.startsWith('text/') || base === 'application/json' || base.endsWith('+json')
    || base === 'application/javascript' || base === 'application/xml' || base.endsWith('+xml');
  return textual ? `${type}; charset=utf-8` : type;
}
