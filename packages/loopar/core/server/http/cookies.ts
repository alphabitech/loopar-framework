import { createHmac, timingSafeEqual } from 'node:crypto';
import type { CookieOptions } from '../../types.ts';

/** The Cookie header as name → value (first one wins, values URI-decoded). */
export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    const name = part.slice(0, eq).trim();
    if (!name || name in out) continue;
    let value = part.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try { out[name] = value.includes('%') ? decodeURIComponent(value) : value; } catch { out[name] = value; }
  }
  return out;
}

/** One Set-Cookie value. `maxAge` is in milliseconds (also sets Expires). */
export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  let cookie = `${name}=${encodeURIComponent(value)}`;
  if (options.maxAge != null) {
    const ms = Number(options.maxAge);
    if (Number.isFinite(ms)) {
      cookie += `; Max-Age=${Math.floor(ms / 1000)}`;
      cookie += `; Expires=${new Date(Date.now() + ms).toUTCString()}`;
    }
  } else if (options.expires) {
    cookie += `; Expires=${options.expires.toUTCString()}`;
  }
  if (options.domain) cookie += `; Domain=${options.domain}`;
  cookie += `; Path=${options.path ?? '/'}`;
  if (options.httpOnly) cookie += '; HttpOnly';
  if (options.secure) cookie += '; Secure';
  const sameSite = options.sameSite === true ? 'Strict' : options.sameSite;
  if (sameSite) cookie += `; SameSite=${sameSite[0].toUpperCase()}${sameSite.slice(1).toLowerCase()}`;
  return cookie;
}

/** `value.signature` (HMAC-SHA256, base64 without padding). */
export function signValue(value: string, secret: string): string {
  return `${value}.${createHmac('sha256', secret).update(value).digest('base64').replace(/=+$/, '')}`;
}

/** The value of a signed string, or null when the signature doesn't match. */
export function unsignValue(signed: string, secret: string): string | null {
  const dot = signed.lastIndexOf('.');
  if (dot < 1) return null;
  const value = signed.slice(0, dot);
  const expected = Buffer.from(signValue(value, secret));
  const given = Buffer.from(signed);
  return expected.length === given.length && timingSafeEqual(expected, given) ? value : null;
}
