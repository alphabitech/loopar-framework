import jwt from 'jsonwebtoken';
import { loopar } from '../loopar.js';
import { CSRF_COOKIE_NAME, generateCsrfToken } from './csrf.ts';
import { getRequest, getTenant } from '../server/router/request-context.ts';
import { setLanguageCookie } from '../server/i18n.ts';
import type { CookieOptions, LooparResponse, SessionUser } from '../types.ts';
import type { JwtPayload } from 'jsonwebtoken';

const getJWTSecret = () => loopar.jwtSecret;
const REFRESH_THRESHOLD = 1800;
/** Same lifetime as JWT login (1d); readable by JS for header + double-submit check. */
const CSRF_COOKIE_MS = 24 * 60 * 60 * 1000;

/** "Keep me signed in": a persistent cookie + a long-lived, sliding token. */
const REMEMBER_DAYS = 30;
const DAY_S = 24 * 60 * 60;
const tokenTtl = (remember: boolean) => (remember ? `${REMEMBER_DAYS}d` : '1d');
/**
 * Without `remember` the cookies have no maxAge: they die with the browser.
 * With it they persist; the token is re-issued at most once a day so an
 * active user stays signed in, and an idle one expires after REMEMBER_DAYS.
 */
const sessionCookieOpts = (httpOnly: boolean, remember: boolean): CookieOptions => ({
  httpOnly, path: '/', ...(remember ? { maxAge: REMEMBER_DAYS * DAY_S * 1000 } : {}),
});
const refreshThreshold = (remember: boolean) => (remember ? (REMEMBER_DAYS - 1) * DAY_S : REFRESH_THRESHOLD);

function setCsrfCookie(token: string | undefined) {
  if (!token) return;
  loopar.cookie.set(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    path: '/',
    maxAge: CSRF_COOKIE_MS,
  });
}

/** The session of a tenant: JWT cookie, "logged" flag cookie and CSRF cookie. */
export default class Auth {
  declare tenantId: string;
  /** httpOnly cookie holding the JWT. */
  declare tokenName: string;
  /** Readable flag cookie: a session exists (the client shows the desk). */
  declare loggedCookieName: string;

  #disabledCache = new Map<string, boolean>();
  #disabledHookBound = false;

  constructor(tenantId: string) {
    this.tenantId = tenantId;
    this.tokenName = `loopar_token_${tenantId}`;
    this.loggedCookieName = `logged_${tenantId}`;
  }

  #bindDisabledInvalidation() {
    if (this.#disabledHookBound) return;
    this.#disabledHookBound = true;
    const drop = ({ doc }) => { this.#disabledCache.delete(doc?.name); this.#disabledCache.delete(doc?.email); };
    loopar.hook("User", "afterSave", drop);
    loopar.hook("User", "afterDelete", drop);
  }

  async disabledUser(user_id: string): Promise<boolean> {
    if ((!loopar.__installed__ || loopar.installing) || (user_id === "Administrator")) return false;

    this.#bindDisabledInvalidation();
    if (this.#disabledCache.has(user_id)) return this.#disabledCache.get(user_id);

    const status = await loopar.db.query('User').where({ name: user_id }).orWhere({ email: user_id })
      .select('disabled').first();

    const disabled = !status || status.disabled === 1 || status.disabled === '1';
    this.#disabledCache.set(user_id, disabled);
    return disabled;
  }

  async getUser(user_id: string | null = null) {
    if (!loopar.__installed__ && loopar.installing) {
      return {
        name: "Administrator"
      }
    }

    return await loopar.db.query('User').where({ name: user_id }).orWhere({ email: user_id })
      .select('name', 'email', 'password', 'disabled', 'profile_picture').first();
  }

  authUser() {
    try {
      const token = loopar.cookie.get(this.tokenName);
      if (!token) return null;
      
      return jwt.verify(token, getJWTSecret());
    } catch (error) {
      console.error(['[Auth.authUser] Error:', error.message]);
      return null;
    }
  }

  /**
   * Clear the session cookies (token, logged flag, CSRF) on the current
   * response, and on `res` when given.
   */
  async killSession(res?: LooparResponse): Promise<null> {
    // Nothing to clear (an anonymous visit): sending expired cookies anyway
    // made every public page set cookies, so no cache could keep it.
    const has = (name: string) => {
      try { return loopar.cookie.get(name) != null; } catch { return true; }
    };
    const names = [this.tokenName, this.loggedCookieName, CSRF_COOKIE_NAME];
    if (!names.some(has)) return null;

    for (const name of names) {
      try { loopar.cookie.remove(name, { path: '/' }); } catch { /* no response in context */ }
      try { res?.clearCookie?.(name, { path: '/' }); } catch { /* headers already sent */ }
    }
    return null;
  }

  async logout() {
    loopar.cookie.remove(this.loggedCookieName);
    return this.killSession();
  }

  user(): string | null {
    const req = getRequest();
    if (req && '__authUserName__' in req) return req.__authUserName__;

    const resolve = () => {
      const token = loopar.cookie.get(this.tokenName);
      if (!token) return null;
      try {
        const userData = jwt.verify(token, getJWTSecret(), { ignoreExpiration: true }) as JwtPayload;
        return userData?.name ?? null;
      } catch (error) {
        return null;
      }
    };

    const name = resolve();
    if (req) req.__authUserName__ = name;
    return name;
  }

  async award(award = true): Promise<SessionUser | null> {
    const token = loopar.cookie.get(this.tokenName);
    
    if (!token) return this.killSession();

    try {
      const userData = jwt.verify(token, getJWTSecret(), { ignoreExpiration: true }) as JwtPayload & SessionUser;

      if (!userData) return this.killSession();

      if (award && await this.disabledUser?.(userData?.name)) return this.killSession();

      const now = Math.floor(Date.now() / 1000);
      const exp = userData.exp || 0;

      const remember = !!userData.remember;
      if (exp - now < refreshThreshold(remember) || !userData.csrfToken) {
        const payload: SessionUser = {
          name: userData.name,
          email: userData.email,
          avatar: userData.avatar,
          profile_picture: userData.profile_picture,
          user_type: userData.user_type,
          mfa: !!userData.mfa,
          remember,
          tenant: this.tenantId,
          csrfToken: userData.csrfToken || generateCsrfToken(),
        };

        const newToken = jwt.sign(payload, getJWTSecret(), { expiresIn: tokenTtl(remember) });
        loopar.cookie.set(this.tokenName, newToken, sessionCookieOpts(true, remember));
        loopar.cookie.set(this.loggedCookieName, '1', sessionCookieOpts(false, remember));
        setCsrfCookie(payload.csrfToken);

        return payload;
      }

      const session: SessionUser = {
        name: userData.name,
        email: userData.email,
        avatar: userData.avatar,
        profile_picture: userData.profile_picture,
        user_type: userData.user_type,
        mfa: !!userData.mfa,
        tenant: userData.tenant || this.tenantId,
        exp: userData.exp,
        iat: userData.iat,
        csrfToken: userData.csrfToken,
      };
      setCsrfCookie(session.csrfToken);
      return session;
    } catch (error) {
      return this.killSession();
    }
  }

  /**
   * On a website domain (tenant `sites`) only Web users may sign in: desk
   * accounts never authenticate there, so its login can't be used to probe
   * or brute-force administrators. Same message as a wrong password — no
   * oracle about which accounts exist or what type they are.
   * Public so a login flow can run it BEFORE a second-factor challenge.
   */
  assertLoginAllowed(user: { user_type?: string } | null | undefined) {
    if (getTenant()?.webApp && user?.user_type !== 'Web') {
      this.killSession();
      loopar.throw({ code: 401, title: 'Login Error', message: 'Invalid user or password' });
    }
  }

  /**
   * `mfa`: the session was opened after a verified second factor.
   * `remember`: "Keep me signed in" — persistent cookie, 30-day sliding token.
   */
  login(user: { name: string; email?: string; profile_picture?: string; user_type?: string; language?: string }, { mfa = false, remember = false } = {}): SessionUser {
    this.assertLoginAllowed(user);

    const payload: SessionUser = {
      name: user.name,
      email: user.email,
      avatar: user.name.substring(0, 1).toUpperCase(),
      profile_picture: user.profile_picture,
      user_type: user.user_type,
      mfa: !!mfa,
      remember: !!remember,
      tenant: this.tenantId,
      csrfToken: generateCsrfToken(),
    };
  
    const token = jwt.sign(payload, getJWTSecret(), { expiresIn: tokenTtl(remember) });
  
    loopar.cookie.set(this.tokenName, token, sessionCookieOpts(true, remember));
    loopar.cookie.set(this.loggedCookieName, '1', sessionCookieOpts(false, remember));
    setCsrfCookie(payload.csrfToken);
    // The user's desk language (empty = system default) travels in its own
    // cookie, so changing it doesn't need a new session token.
    if (user && 'language' in user) setLanguageCookie(user.language);

    return payload;
  }

  validateTenant(userData: { tenant?: string }): boolean {
    if (userData.tenant && userData.tenant !== this.tenantId) {
      console.warn(`[Auth] Token tenant mismatch: expected ${this.tenantId}, got ${userData.tenant}`);
      return false;
    }
    return true;
  }
}