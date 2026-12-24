import { AsyncLocalStorage } from "node:async_hooks";
import type { CookieOptions, LooparRequest, LooparResponse, RequestStore, TenantEntry } from "../../types.ts";

class RequestContextStorage {
  #storage = new AsyncLocalStorage<RequestStore>();

  getStore(): RequestStore | undefined {
    return this.#storage.getStore();
  }

  /**
   * Run `next` inside a request-scoped context.
   *
   * The store carries `{ req, res, tenant }` — `tenant` is the TenantRegistry
   * entry resolved once per request by the first middleware in server.ts, and
   * is THE tenant identity for everything downstream. That's why it lives in
   * AsyncLocalStorage and not on a singleton.
   */
  run<T>({ req, res, tenant, operator }: RequestStore = {}, next: () => T): T {
    return this.#storage.run({ req, res, tenant, ...(operator ? { operator } : {}) }, next);
  }
}

export const requestContext = new RequestContextStorage();

/** The current request context. */
export function getContext(): RequestStore | undefined {
  return requestContext.getStore();
}

/**
 * Get the tenant resolved for the current request (`webApp`: the website
 * the domain serves, when it is a site domain).
 */
export function getTenant(): TenantEntry | undefined {
  return getContext()?.tenant;
}

/** The current request object. */
export function getRequest(): LooparRequest | undefined {
  return getContext()?.req;
}

/** The current response object. */
export function getResponse(): LooparResponse | undefined {
  return getContext()?.res;
}

/**
 * Cookie Manager - handles cookie operations using request context
 */
export const cookieManager = {
  /**
   * Get a cookie value
   * @param {string} name - Cookie name
   * @returns {string | undefined}
   */
  get(name: string): string | undefined {
    const req = getRequest();
    if (!req) return undefined;
    
    // Support both parsed cookies and raw cookies
    if (req.cookies) {
      return req.cookies[name];
    }
    
    // Fallback to parsing cookie header
    const cookieHeader = req.headers?.cookie;
    if (!cookieHeader) return undefined;
    
    const cookies = cookieHeader.split(';').reduce<Record<string, string>>((acc, cookie) => {
      const [key, value] = cookie.trim().split('=');
      acc[key] = decodeURIComponent(value || '');
      return acc;
    }, {});
    
    return cookies[name];
  },

  /**
   * Set a cookie
   * @param {string} name - Cookie name
   * @param {string} value - Cookie value
   * @param {Object} options - Cookie options (maxAge, httpOnly, secure, etc.)
   */
  set(name: string, value: string, options: CookieOptions = {}) {
    const res = getResponse();
    if (!res || res.headersSent) return;

    // Secure follows the real connection (req.secure: the edge's TLS, or a
    // loopback proxy's X-Forwarded-Proto), not NODE_ENV. So a tenant reached
    // over its HTTPS domain still gets Secure cookies, while the same tenant
    // reached directly over HTTP by IP gets a usable, non-Secure cookie.
    const req = getRequest();

    res.cookie(name, value, {
      httpOnly: true,
      secure: req?.secure === true,
      sameSite: 'lax',
      ...options
    });
  },

  /**
   * Remove a cookie
   * @param {string} name - Cookie name
   * @param {Object} options - Cookie options
   */
  remove(name: string, options: CookieOptions = {}) {
    const res = getResponse();
    if (!res || res.headersSent) return;
    
    res.clearCookie(name, options);
  },

  /**
   * Get all cookies
   * @returns {Object}
   */
  getAll(): Record<string, string> {
    const req = getRequest();
    return req?.cookies || {};
  }
};

/**
 * Session Manager - handles session operations using request context
 */
export const sessionManager = {
  /**
   * Get a session value
   * @param {string} key - Session key
   * @returns {any}
   */
  get(key?: string) {
    const req = getRequest();
    if (!req?.session) return undefined;
    return key ? req.session[key] : req.session;
  },

  /**
   * Set a session value
   * @param {string} key - Session key
   * @param {any} value - Session value
   */
  set(key: string, value: unknown) {
    const req = getRequest();
    if (!req?.session) return;
    req.session[key] = value;
  },

  /**
   * Remove a session value
   * @param {string} key - Session key
   */
  remove(key: string) {
    const req = getRequest();
    if (!req?.session) return;
    delete req.session[key];
  },

  /**
   * Destroy the session
   * @returns {Promise<void>}
   */
  destroy(): Promise<void> {
    return new Promise<void>((resolve, reject) => {

      const req = getRequest();
      if (!req?.session?.destroy) {
        resolve();
        return;
      }
      req.session.destroy((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  },

  /**
   * Get the full session object
   * @returns {Object | undefined}
   */
  getAll() {
    const req = getRequest();
    return req?.session;
  }
};