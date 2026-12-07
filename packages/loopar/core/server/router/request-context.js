import { AsyncLocalStorage } from "node:async_hooks";

class RequestContextStorage {
  #storage = new AsyncLocalStorage();

  getStore() {
    return this.#storage.getStore();
  }

  /**
   * Run `next` inside a request-scoped context.
   *
   * The store carries `{ req, res, tenant }` — `tenant` is the TenantRegistry
   * entry resolved once per request by the first middleware in server.js, and
   * is THE tenant identity for everything downstream. That's why it lives in
   * AsyncLocalStorage and not on a singleton.
   */
  run({ req, res, tenant } = {}, next) {
    return this.#storage.run({ req, res, tenant }, next);
  }
}

export const requestContext = new RequestContextStorage();

/**
 * Get the current request context
 * @returns {{ req: Object, res: Object, tenant: Object } | undefined}
 */
export function getContext() {
  return requestContext.getStore();
}

/**
 * Get the tenant resolved for the current request (`webApp`: the website
 * the domain serves, when it is a site domain).
 * @returns {{ name: string, domain: string, port: number|null, webApp?: object|null } | undefined}
 */
export function getTenant() {
  return getContext()?.tenant;
}

/**
 * Get the current request object
 * @returns {import('../../types.ts').LooparRequest | undefined}
 */
export function getRequest() {
  return getContext()?.req;
}

/**
 * Get the current response object
 * @returns {import('../../types.ts').LooparResponse | undefined}
 */
export function getResponse() {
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
  get(name) {
    const req = getRequest();
    if (!req) return undefined;
    
    // Support both parsed cookies and raw cookies
    if (req.cookies) {
      return req.cookies[name];
    }
    
    // Fallback to parsing cookie header
    const cookieHeader = req.headers?.cookie;
    if (!cookieHeader) return undefined;
    
    const cookies = cookieHeader.split(';').reduce((acc, cookie) => {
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
  set(name, value, options = {}) {
    const res = getResponse();
    if (!res || res.headersSent) return;

    // Secure follows the real connection (req.secure, populated from Caddy's
    // X-Forwarded-Proto via `trust proxy`), not NODE_ENV. So a tenant reached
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
  remove(name, options = {}) {
    const res = getResponse();
    if (!res || res.headersSent) return;
    
    res.clearCookie(name, options);
  },

  /**
   * Get all cookies
   * @returns {Object}
   */
  getAll() {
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
  get(key) {
    const req = getRequest();
    if (!req?.session) return undefined;
    return key ? req.session[key] : req.session;
  },

  /**
   * Set a session value
   * @param {string} key - Session key
   * @param {any} value - Session value
   */
  set(key, value) {
    const req = getRequest();
    if (!req?.session) return;
    req.session[key] = value;
  },

  /**
   * Remove a session value
   * @param {string} key - Session key
   */
  remove(key) {
    const req = getRequest();
    if (!req?.session) return;
    delete req.session[key];
  },

  /**
   * Destroy the session
   * @returns {Promise<void>}
   */
  destroy() {
    return new Promise((resolve, reject) => {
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