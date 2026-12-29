import jwt from 'jsonwebtoken';
import { loopar } from '../loopar.ts';
import { CSRF_COOKIE_NAME, generateCsrfToken } from './csrf.ts';
import { getRequest, getTenant } from '../server/router/request-context.ts';
import { setLanguageCookie } from '../server/i18n.ts';
import { closeSignIns, isSignedIn, keepSignIn, openSignIn, signIns } from './sign-ins.ts';
import type { CookieOptions, LooparResponse, SessionUser } from '../types.ts';
import type { JwtPayload } from 'jsonwebtoken';

const getJWTSecret = () => loopar.jwtSecret;
/** Same lifetime as JWT login (1d); readable by JS for header + double-submit check. */
const CSRF_COOKIE_MS = 24 * 60 * 60 * 1000;

/** "Keep me signed in": a persistent cookie + a long-lived, sliding token. */
const REMEMBER_DAYS = 30;
const DAY_S = 24 * 60 * 60;
const tokenTtl = (remember: boolean) => (remember ? REMEMBER_DAYS * DAY_S : DAY_S);
/**
 * Without `remember` the cookies have no maxAge: they die with the browser.
 * The token is made again while it is used (each hour or, with `remember`,
 * each day), so an active user stays signed in; left alone, it ends after a
 * day, or after REMEMBER_DAYS. Then it is over: nothing brings it back.
 */
const sessionCookieOpts = (httpOnly: boolean, remember: boolean): CookieOptions => ({
  httpOnly, path: '/', ...(remember ? { maxAge: REMEMBER_DAYS * DAY_S * 1000 } : {}),
});
const refreshThreshold = (remember: boolean) => tokenTtl(remember) - (remember ? DAY_S : 60 * 60);

/** Read by the desk once, after signing in: in how many other places the user is signed in. */
const ELSEWHERE_COOKIE = 'signed_in_elsewhere';

/** What the session's token says. `sid`: its file in sign-ins.ts. `pass`: see pass(). */
type Session = SessionUser & JwtPayload & { sid?: string; pass?: true };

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

  /** The session of this request, if it still counts: signed here, not over, and not closed from another place. */
  #session(): Session | null {
    const token = loopar.cookie.get(this.tokenName);
    if (!token) return null;
    try {
      const it = jwt.verify(token, getJWTSecret()) as Session;
      return it?.name && (it.pass || isSignedIn(it.name, it.sid)) ? it : null;
    } catch {
      return null;
    }
  }

  authUser() {
    return this.#session();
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
    const mine = this.#session();
    if (mine?.sid) closeSignIns(mine.name, [mine.sid], { quiet: true });
    loopar.cookie.remove(this.loggedCookieName);
    return this.killSession();
  }

  user(): string | null {
    const req = getRequest();
    if (req && '__authUserName__' in req) return req.__authUserName__;

    const name = this.#session()?.name ?? null;
    if (req) req.__authUserName__ = name;
    return name;
  }

  async award(award = true): Promise<SessionUser | null> {
    try {
      const it = this.#session();
      if (!it || (award && await this.disabledUser(it.name))) return this.killSession();

      const remember = !!it.remember;
      const session: SessionUser = {
        name: it.name,
        email: it.email,
        avatar: it.avatar,
        profile_picture: it.profile_picture,
        user_type: it.user_type,
        mfa: !!it.mfa,
        tenant: it.tenant || this.tenantId,
        csrfToken: it.csrfToken || generateCsrfToken(),
      };
      if (!it.pass && (it.exp - Date.now() / 1000 < refreshThreshold(remember) || !it.csrfToken)) {
        keepSignIn(it.name, it.sid, Date.now() + tokenTtl(remember) * 1000);
        this.#setToken({ ...session, remember }, it.sid);
        return { ...session, remember };
      }
      setCsrfCookie(session.csrfToken);
      return { ...session, exp: it.exp, iat: it.iat };
    } catch (error) {
      return this.killSession();
    }
  }

  #setToken(payload: SessionUser, sid: string) {
    const remember = !!payload.remember;
    const token = jwt.sign({ ...payload, sid }, getJWTSecret(), { expiresIn: tokenTtl(remember) });
    loopar.cookie.set(this.tokenName, token, sessionCookieOpts(true, remember));
    loopar.cookie.set(this.loggedCookieName, '1', sessionCookieOpts(false, remember));
    setCsrfCookie(payload.csrfToken);
  }

  /** Where a user is signed in; `mine`, the one of this request. */
  signedIn(name = this.user()) {
    const mine = this.#session();
    return name ? signIns(name).map((s) => ({ ...s, mine: mine?.name === name && s.id === mine.sid })) : [];
  }

  /** Close sessions of a user: those or, without saying which, all but the one of this request. */
  closeSignedIn(name: string, ids?: string[]) {
    const mine = this.#session(), own = mine?.name === name ? mine.sid : null;
    return closeSignIns(name, (ids ?? signIns(name).map((s) => s.id)).filter((id) => id !== own));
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
  
    // Signed in again in the same browser: the one it had is this one.
    const had = this.#session();
    if (had?.sid) closeSignIns(had.name, [had.sid], { quiet: true });
    const others = signIns(user.name).length;
    this.#setToken(payload, openSignIn(user.name, { until: Date.now() + tokenTtl(!!remember) * 1000, remember: !!remember }));
    if (others) loopar.cookie.set(ELSEWHERE_COOKIE, String(others), { httpOnly: false, path: '/', maxAge: 5 * 60_000 });
    // The user's desk language (empty = system default) travels in its own
    // cookie, so changing it doesn't need a new session token.
    if (user && 'language' in user) setLanguageCookie(user.language);

    return payload;
  }

  /**
   * The cookies of a session of a few minutes that nobody signs in for: a
   * program of this machine that looks at a page (server/builder-ipc.ts). It
   * ends when it says, and it is never renewed.
   */
  pass(name: string, minutes = 5): { cookies: Record<string, string>; until: number } {
    const until = Date.now() + minutes * 60_000, csrfToken = generateCsrfToken();
    const token = jwt.sign({ name, email: name, avatar: name.substring(0, 1).toUpperCase(), user_type: 'System', mfa: false, tenant: this.tenantId, csrfToken, pass: true }, getJWTSecret(), { expiresIn: minutes * 60 });
    return { cookies: { [this.tokenName]: token, [this.loggedCookieName]: '1', [CSRF_COOKIE_NAME]: csrfToken }, until };
  }

  validateTenant(userData: { tenant?: string }): boolean {
    if (userData.tenant && userData.tenant !== this.tenantId) {
      console.warn(`[Auth] Token tenant mismatch: expected ${this.tenantId}, got ${userData.tenant}`);
      return false;
    }
    return true;
  }
}