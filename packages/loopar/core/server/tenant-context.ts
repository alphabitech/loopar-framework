import path from 'path';
import crypto from 'node:crypto';
import { loopar } from '../loopar.ts';
import { FileSessionStore } from './lib/FileSessionStorage.ts';
import { signValue, unsignValue } from './http/cookies.ts';
import type { HttpRequest } from './http/request.ts';
import type { HttpResponse } from './http/response.ts';
import type { Next } from './http/app.ts';

/** A session lives a day after its last change. */
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

interface TenantSessions {
  name: string;
  secret: string;
  store: FileSessionStore;
}

/** Per tenant: its cookie name, signing secret and file store under sites/<tenant>/sessions. */
const sessionsByTenant = new Map<string, TenantSessions>();

function tenantSessions(tenantId: string): TenantSessions {
  let entry = sessionsByTenant.get(tenantId);
  if (!entry) {
    entry = {
      name: `loopar_${tenantId}`,
      secret: crypto.createHash('sha256').update(`${loopar.jwtSecret}:session`).digest('hex'),
      store: new FileSessionStore({ path: path.join(loopar.pathRoot, 'sites', tenantId, 'sessions'), reapInterval: 3600 }),
    };
    sessionsByTenant.set(tenantId, entry);
  }
  return entry;
}

/** The session's own keys (what is saved). */
const ownData = (session: Record<string, unknown>) => JSON.stringify(session);

/**
 * The tenant's server-side session (`loopar.session`): a signed cookie
 * `loopar_<tenant>` naming a file in the tenant's sessions folder. Read only
 * when the cookie comes; written, and the cookie set, only when the request
 * changed it. `req.session.destroy()` deletes it.
 */
export default async function tenantContextMiddleware(req: HttpRequest, res: HttpResponse, next: Next) {
  const tenantId = loopar.requestTenantId;
  if (!tenantId) return res.status(400).json({ error: 'Tenant not identified' });

  const { name, secret, store } = tenantSessions(tenantId);
  const cookie = req.cookies[name];
  let sid = cookie?.startsWith('s:') ? unsignValue(cookie.slice(2), secret) : null;
  let data: Record<string, unknown> = {};
  if (sid) {
    const stored = await store.get(sid);
    if (stored) {
      const { cookie: _expiry, ...rest } = stored;
      data = rest;
    } else {
      sid = null;
    }
  }

  const initial = ownData(data);
  let destroyed = false;
  Object.defineProperty(data, 'destroy', {
    enumerable: false,
    value(callback?: (err?: unknown) => void) {
      destroyed = true;
      for (const key of Object.keys(data)) delete data[key];
      const done = sid ? store.destroy(sid) : Promise.resolve();
      done.then(() => callback?.(), (err) => callback?.(err));
    },
  });
  req.session = data;

  res.beforeSend(async () => {
    if (destroyed || ownData(data) === initial) return;
    sid ??= crypto.randomBytes(24).toString('base64url');
    await store.set(sid, { ...data, cookie: { expires: new Date(Date.now() + SESSION_TTL_MS) } });
    res.cookie(name, `s:${signValue(sid, secret)}`, {
      httpOnly: true,
      // Secure only when the request really is HTTPS (the edge's :443, or a loopback proxy).
      secure: req.secure,
      sameSite: 'lax',
      maxAge: SESSION_TTL_MS,
    });
  });

  next();
}
