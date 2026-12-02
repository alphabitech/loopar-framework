
'use strict';

import {loopar, BaseController, markStepUp, stepUpLocked, registerStepUpFailure, markOauthProof, takeOauthProof} from 'loopar';
import {validatePasswordResetToken, generatePasswordResetToken, resetPassword, findAccountByEmail} from "./recovery.js"
import {sendPasswordResetEmail, sendUsernameReminderEmail} from "./recovery-email.js"
import {getProvider, providerKeys, providerLabel, generateState, generateCodeVerifier} from "./oauth-providers.js"
import {setOauthTx, readOauthTx, clearOauthTx, oauthRedirectUri, loadProviderConfig, parseScopes, linkUser} from "./oauth.js"
import {completeLogin, verifyChallenge, cancelChallenge, verifyFactor, hasMfa} from "./mfa.js"
import {confirmEmailChange} from "./email-change.js"
import {signInWithLink} from "./sign-in-link.js"

export default class AuthController extends BaseController {
 static actionsEnabled = ['login', 'logout', 'requestReset', 'oauthCallback'];
  // Mutations: never reachable over GET.
  static postOnlyActions = ['mfaVerify', 'mfaCancel', 'reauthenticate'];
  // Any logged user may re-authenticate themselves (no role grant needed).
  static freeActions = ['reauthenticate', 'stepUpOptions'];
  
  constructor(props){
    super(props);
  }

  async publicActionLogin() {
    return await this.#makeAction('Login', async (form) => {
      const user = await form.verifyCredentials();
      const result = await completeLogin(user, {
        landing: (row) => this.#postLoginDestination(row),
        remember: loopar.utils.trueValue(this.body?.keep_me_sign_in),
      });

      if (result.mfa_locked) {
        loopar.throw({
          code: 429,
          title: 'Too many attempts',
          message: 'Too many verification attempts. Try again in a few minutes.',
        });
      }

      // Second factor pending: the client shows the code step.
      if (result.mfa_required) {
        return this.success('Verification required', { mfa_required: true, notify: false });
      }

      return this.#sessionOpened(result.session, this.#postLoginDestination(result.session));
    });
  }

  /**
   * POST /auth/mfaVerify { code } | { recovery_code } — second step of a
   * login whose user has 2FA on. The pending challenge rides a signed cookie
   * set by the first step (password, OAuth or claim).
   */
  async publicActionMfaVerify() {
    const { code, recovery_code } = this.body || {};
    const { session, landing } = await verifyChallenge({ code, recovery_code });
    return this.#sessionOpened(session, landing || this.#postLoginDestination(session));
  }

  /** POST /auth/mfaCancel — "back to sign in" from the code step. */
  async publicActionMfaCancel() {
    cancelChallenge();
    return this.success('ok', { notify: false });
  }

  #sessionOpened(session, destination) {
    // In-place login (web modal): no navigation, the client soft-refreshes.
    if (this.query.inModal || this.req.__WORKSPACE_NAME__ === 'web') {
      return this.success('Welcome', { user: session || null, notify: false });
    }

    // Full-page login: safe return URL if given, else land by user type.
    return this.redirect(destination, { hard: true });
  }

  /** Validated `?redirect=` first, else landing by user type. */
  #postLoginDestination(session) {
    const webLanding = process.env.WEB_LANDING || '/';
    const back = this.#safeReturnUrl(this.query.redirect);
    if (back) return back;
    return session?.user_type === 'Web' ? webLanding : '/desk';
  }

  /** Anti open-redirect: same-origin absolute paths only, never /auth (would loop). */
  #safeReturnUrl(url) {
    if (typeof url !== 'string' || !url) return null;
    if (!url.startsWith('/') || url.startsWith('//')) return null;
    if (url.toLowerCase().startsWith('/auth')) return null;
    return url;
  }

  async publicActionLogout() {
    loopar.auth.logout();

    // POST (web/ajax) → stay on the current page; GET (desk link) → login.
    if (this.method === 'POST') {
      return this.success('Logged out', { notify: false });
    }
    return this.redirect('/auth/login');
  }

  async publicActionRegister() {
    return await this.#makeAction('Register');
  }

  /**
   * Forgot username: mails the account's user name to its own address. Same
   * answer whether or not the email exists (no account enumeration); a send
   * failure is logged, not surfaced, for the same reason.
   */
  async publicActionRecoveryUser() {
    const self = this;
    return await this.#makeAction('Reset User', async () => {
      const email = String(self.body?.email || '').trim();
      const user = await findAccountByEmail(email);

      if (user && !(user.disabled && user.name !== 'Administrator')) {
        try {
          await sendUsernameReminderEmail(user);
        } catch (err) {
          console.error('[auth/recoveryUser] failed to send email:', err?.message);
        }
      }

      return `If an account uses ${email}, we sent its username there.`;
    });
  }

  async publicActionRecoveryPasswordRequest() {
    const self = this;
    return await this.#makeAction('Reset Password Request', async () => {
      const { email } = self.body;
  
      const { ok, user, rawToken } = await generatePasswordResetToken(email);
  
      if (user && rawToken) {
        await sendPasswordResetEmail(user, rawToken);
      }
  
      return `We sent a password reset link to ${email}.`;
    });
  }

  async publicActionRecoveryPassword() {
    return await this.#makeAction('Reset Password', async () => {
      const { token, new_password, confirm_password } = this.body;

      try {
        await resetPassword(token, new_password, confirm_password);
        return this.success('Password reset successful.');
      } catch (e) {
        return this.error(e.message);
      }
    });
  }

  async publicActionValidateResetToken() {
    const { token } = this.query;
    const { valid, reason, purpose } = await validatePasswordResetToken(token);

    if (!valid) {
      return { valid: false, reason }
    }

    // `invitation`: a new account choosing its first password (the form says so).
    return { valid: true, purpose }
  }

  /**
   * GET /auth/claim?token=<jwt> — one-time magic-link from the cloud control
   * plane. Verifies the token server→server (CLOUD_VERIFIER_URL +
   * CLOUD_VERIFIER_TOKEN, written to the tenant's .env at provisioning),
   * finds the local user by email and opens a session. Missing env vars =
   * tenant not cloud-provisioned.
   */
  async publicActionClaim() {
    const token = String(this.query?.token || '').trim();
    if (!token) {
      return this.redirect('/auth/login?claim=missing_token');
    }

    const { url: verifierUrl, token: verifierToken } = loopar.cloudVerifier;

    if (!verifierUrl || !verifierToken) {
      console.error('[auth/claim] tenant is not cloud-provisioned (missing CLOUD_VERIFIER_URL / CLOUD_VERIFIER_TOKEN)');
      return this.redirect('/auth/login?claim=not_supported');
    }

    let verifyResp;
    try {
      const r = await fetch(verifierUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Loopar-Tenant-Secret': verifierToken,
          'X-Loopar-Tenant-Id':     loopar.tenantId || '',
        },
        body: JSON.stringify({ token }),
      });
      verifyResp = await r.json();
    } catch (err) {
      // Don't log the JWT — it's user-bound; the URL is enough to debug.
      console.error('[auth/claim] verifier call failed:', err.message, verifierUrl);
      return this.redirect('/auth/login?claim=verifier_unreachable');
    }

    if (!verifyResp?.valid) {
      const reason = encodeURIComponent(verifyResp?.reason || 'invalid');
      return this.redirect(`/auth/login?claim=${reason}`);
    }

    // Usually resolves to `Administrator` (installer sets the customer's email).
    const email = String(verifyResp.email || '').trim().toLowerCase();
    if (!email) {
      return this.redirect('/auth/login?claim=no_email');
    }

    const user = await loopar.db.getDoc('User', { email });
    if (!user) {
      console.warn(`[auth/claim] no User row found for email "${email}"`);
      return this.redirect('/auth/login?claim=user_not_found');
    }

    const result = await completeLogin(user, { landing: '/desk' });
    if (result.mfa_locked) return this.redirect('/auth/login?claim=mfa_locked');
    if (result.mfa_required) return this.redirect('/auth/login?mfa=1');

    // No forced /auth/set-password — the desk banner (must_change_password)
    // and Profile's "Reset by email" cover it.
    return this.redirect('/desk', { hard: true });
  }

  /**
   * GET /auth/link?token=… — sign-in link of a portal user (sign-in-link.js):
   * opens the session and lands on the page the link was made for.
   */
  async publicActionLink() {
    return this.redirect(await signInWithLink(this.query?.token), { hard: true });
  }

  /**
   * POST /auth/requestReset (authenticated) — Profile's "Reset by email"
   * button; no current password needed. Always answers success to avoid
   * leaking user existence.
   */
  /**
   * POST Auth/reauthenticate   body: { password, code? | recovery_code? }
   *
   * Step-up: the logged user proves again they are at the keyboard before a
   * protected change (email, password… see field write_policy). Password
   * always; the 2FA code too when the user has it on.
   *   → { verified: true }      proof stored in the session (5 min)
   *   → { mfa_required: true }  password ok, the code is still missing
   * Failures count per session (and the login rate limit applies).
   */
  async actionReauthenticate() {
    const name = loopar.auth.user();
    if (!name) loopar.throw({ code: 401, message: 'You must be logged in.' });

    if (stepUpLocked()) {
      loopar.throw({ code: 429, title: 'Too many attempts', message: 'Too many failed attempts. Try again in a few minutes.' });
    }

    const { password, code, recovery_code, via } = this.body || {};

    if (via === 'oauth') {
      // First factor = the OAuth re-sign-in just completed in the popup
      // (publicActionOauthCallback, step-up mode); only reached with 2FA on.
      if (!takeOauthProof(name)) {
        loopar.throw({ code: 401, title: 'Verification expired', message: 'Sign in with your provider again.' });
      }
    } else {
      const row = await loopar.db.query('User').where({ name }).select('name', 'password').first();
      if (!row || !password || !(await loopar.verifyHash(String(password), row.password))) {
        registerStepUpFailure();
        loopar.throw({ code: 401, title: 'Verification failed', message: 'Incorrect password.' });
      }
    }

    if (await hasMfa(name)) {
      // Plain objects (no `message`): the client needs the flags.
      if (!code && !recovery_code) {
        // Keep the OAuth first factor for the call that brings the code.
        if (via === 'oauth') markOauthProof(name);
        return { mfa_required: true };
      }
      try {
        await verifyFactor(name, { code, recovery_code });
      } catch (err) {
        registerStepUpFailure();
        throw err;
      }
    }

    markStepUp(name);
    return { verified: true };
  }

  /**
   * POST Auth/stepUpOptions — how the logged user can re-authenticate:
   * always the password; plus the OAuth provider their account is linked to
   * (Google/GitHub sign-ups never knew a password) when it is configured.
   *   → { password: true, oauth: [{ provider, label }], mfa: bool }
   */
  async actionStepUpOptions() {
    const name = loopar.auth.user();
    if (!name) loopar.throw({ code: 401, message: 'You must be logged in.' });

    const row = await loopar.db.query('User').where({ name }).select('oauth_provider').first();
    const oauth = [];
    const key = String(row?.oauth_provider || '').toLowerCase();
    if (key && getProvider(key) && await loadProviderConfig(key)) {
      oauth.push({ provider: key, label: providerLabel(key) });
    }
    return { password: true, oauth, mfa: await hasMfa(name) };
  }

  /**
   * GET /auth/confirmEmailChange?token=… — link sent to the NEW address of a
   * verified email change (see email-change.js). Public: the token is the
   * proof; it is single-use and expires in 24 h.
   */
  async publicActionConfirmEmailChange() {
    const result = await confirmEmailChange(this.query?.token);
    const qs = result.ok ? 'email_changed=1' : `email_change=${encodeURIComponent(result.reason)}`;

    const current = loopar.auth.user();
    if (!current) return this.redirect(`/auth/login?${qs}`, { hard: true });

    const row = await loopar.db.query('User').where({ name: current }).select('user_type').first();
    const base = row?.user_type === 'Web' ? '/portal' : '/desk';
    return this.redirect(`${base}/Profile/update?${qs}`, { hard: true });
  }

  async actionRequestReset() {
    // `loopar.auth.user()` returns the User row's `name`; the email comes from the row.
    const name = loopar.auth?.user?.();
    if (!name) {
      return this.error('You must be logged in to reset your password.');
    }

    const user = await loopar.db.getDoc('User', { name });
    if (!user?.email) {
      return this.success('If your account has an email on file, a reset link is on its way.');
    }

    const { rawToken } = await generatePasswordResetToken(user.email);
    if (rawToken) {
      try {
        await sendPasswordResetEmail(user, rawToken);
      } catch (err) {
        console.error('[auth/requestReset] failed to send email:', err.message);
        return this.error('Could not send the reset email. Please try again in a few minutes.');
      }
    }

    return this.success(`We sent a reset link to ${user.email}.`);
  }

  /**
   * GET /auth/oauth?provider=<google|github> — starts the Authorization Code
   * flow: CSRF `state` (+ PKCE for OIDC) stashed in a signed cookie, then
   * 302 to the provider.
   */
  async publicActionOauth() {
    const providerKey = String(this.query?.provider || '').trim().toLowerCase();
    // `popup=1` marks a window.open flow: the callback then answers with the
    // popup-close page (postMessage + close) instead of navigating.
    const popup = this.query?.popup === '1' || this.query?.popup === 1;
    // `stepup=1`: re-authenticate the LOGGED user (protected field change)
    // instead of signing in. Popup only, and only for a live session.
    const stepUp = this.query?.stepup === '1' || this.query?.stepup === 1;
    const stepUpUser = stepUp ? loopar.auth.user() : null;
    if (stepUp && (!popup || !stepUpUser)) return this.#oauthFinish({ popup: true }, { ok: false, reason: 'stepup_unavailable' });
    const provider = getProvider(providerKey);
    if (!provider) return this.redirect('/auth/login?oauth=unknown_provider');

    const cfg = await loadProviderConfig(providerKey);
    if (!cfg) return this.redirect('/auth/login?oauth=not_configured');

    const redirectURI = oauthRedirectUri(this.req);
    const client = provider.client(cfg, redirectURI);
    const state = generateState();
    const scopes = parseScopes(cfg.scopes) || provider.defaultScopes;

    let codeVerifier = null;
    let url;
    if (provider.usesPKCE) {
      codeVerifier = generateCodeVerifier();
      url = provider.authUrl(client, { state, codeVerifier, scopes });
    } else {
      url = provider.authUrl(client, { state, scopes });
    }

    if (stepUp && provider.reauthParams) {
      for (const [k, v] of Object.entries(provider.reauthParams)) url.searchParams.set(k, v);
    }

    // "Keep me signed in" checked on the login form when the button was pressed.
    const remember = !stepUp && (this.query?.remember === '1' || this.query?.remember === 1);
    setOauthTx({ provider: providerKey, state, codeVerifier, popup, stepUpUser, remember });
    return this.redirect(url.toString(), { hard: true });
  }

  /**
   * Terminal response for the OAuth callback, aware of how the flow started.
   *
   * Popup flow → a tiny self-contained page that postMessages the result to
   * `window.opener` (origin-strict: targetOrigin is the page's own origin,
   * never '*') and closes itself. Full-page flow → the usual redirects.
   * When the tx cookie is missing/expired we can't know the flow — fall back
   * to redirect (worst case the login page renders inside the popup).
   */
  #oauthFinish(tx, { ok, landing = null, reason = null, extra = null }) {
    if (!tx?.popup) {
      // Second factor pending: the login page resumes at the code step.
      if (reason === 'mfa_required') return this.redirect('/auth/login?mfa=1');
      return ok
        ? this.redirect(landing, { hard: true })
        : this.redirect(`/auth/login?oauth=${encodeURIComponent(reason || 'login_failed')}`);
    }

    const payload = JSON.stringify({
      type: 'loopar:oauth',
      ok: !!ok,
      landing: ok ? landing : null,
      reason: ok ? null : (reason || 'login_failed'),
      ...(extra || {}),
    }).replace(/</g, '\\u003c');

    // Fallback when the window can't close itself (opener gone / opened as a
    // tab): the session cookie is already set on success, so landing works.
    const fallbackUrl = ok
      ? (landing || '/')
      : `/auth/login?oauth=${encodeURIComponent(reason || 'login_failed')}`;

    return this.html(`<!doctype html>
<html><head><meta charset="utf-8"><title>Signing in…</title></head>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
<p style="opacity:.6">Completing sign in…</p>
<script>
(function () {
  var payload = ${payload};
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(payload, window.location.origin);
    }
  } catch (e) {}
  window.close();
  setTimeout(function () {
    window.location.replace(${JSON.stringify(fallbackUrl)});
  }, 400);
})();
</script>
</body></html>`);
  }

  /**
   * Step-up through the provider: the identity that just signed in must be
   * the logged user's own (linked provider+sub, or their verified email).
   * No session is opened or changed; the proof goes to the session store.
   */
  async #oauthStepUp(tx, profile) {
    const fail = (reason) => this.#oauthFinish(tx, { ok: false, reason, extra: { stepup: true } });

    const current = loopar.auth.user();
    if (!current || current !== tx.stepUpUser) return fail('session_mismatch');

    const row = await loopar.db.query('User').where({ name: current })
      .select('name', 'email', 'oauth_provider', 'oauth_sub').first();
    const sameSub = row?.oauth_sub && row.oauth_provider === tx.provider && String(row.oauth_sub) === String(profile.sub);
    const sameEmail = row?.email && String(row.email).toLowerCase() === String(profile.email).toLowerCase();
    if (!sameSub && !sameEmail) return fail('identity_mismatch');

    if (await hasMfa(current)) {
      markOauthProof(current);
      return this.#oauthFinish(tx, { ok: true, extra: { stepup: true, mfa_required: true } });
    }

    markStepUp(current);
    return this.#oauthFinish(tx, { ok: true, extra: { stepup: true } });
  }

  /**
   * GET /auth/oauthCallback?code&state — validates `state` against the tx
   * cookie, exchanges the code, links the verified email to a local User
   * (creates one only with allow_signup) and opens the session.
   */
  async publicActionOauthCallback() {
    const code = this.query?.code;
    const state = this.query?.state;
    const providerError = this.query?.error;

    // Read the tx FIRST: even error responses need to know whether the flow
    // runs in a popup (close-page) or a full page (redirect).
    const tx = readOauthTx();
    clearOauthTx();

    if (providerError) {
      return this.#oauthFinish(tx, { ok: false, reason: providerError });
    }

    if (!tx || !code || !state || state !== tx.state) {
      return this.#oauthFinish(tx, { ok: false, reason: 'invalid_state' });
    }

    const provider = getProvider(tx.provider);
    const cfg = await loadProviderConfig(tx.provider);
    if (!provider || !cfg) return this.#oauthFinish(tx, { ok: false, reason: 'not_configured' });

    const client = provider.client(cfg, oauthRedirectUri(this.req));

    let tokens;
    try {
      tokens = await provider.exchange(client, { code, codeVerifier: tx.codeVerifier });
    } catch (err) {
      console.error('[auth/oauth] code exchange failed:', err?.message);
      return this.#oauthFinish(tx, { ok: false, reason: 'exchange_failed' });
    }

    let profile;
    try {
      profile = await provider.profile(tokens);
    } catch (err) {
      console.error('[auth/oauth] profile fetch failed:', err?.message);
      return this.#oauthFinish(tx, { ok: false, reason: 'profile_failed' });
    }

    /* console.log('[auth/oauth] profile resolved:', {
      provider: tx.provider,
      email: profile?.email,
      email_verified: profile?.email_verified,
      sub: profile?.sub,
    }); */

    if (!profile?.email || !profile.email_verified) {
      return this.#oauthFinish(tx, { ok: false, reason: 'email_unverified' });
    }

    if (tx.stepUpUser) return await this.#oauthStepUp(tx, profile);

    let user, reason;
    try {
      ({ user, reason } = await linkUser(profile, cfg, tx.provider));
    } catch (err) {
      console.error('[auth/oauth] linking failed:', err?.message);
      return this.#oauthFinish(tx, { ok: false, reason: 'link_error' });
    }
    console.log('[auth/oauth] link result:', { matchedUser: user?.name || null, reason: reason || null });
    if (!user) {
      return this.#oauthFinish(tx, { ok: false, reason: reason || 'login_failed' });
    }

    // System users → desk; Web users (self-signup) → website.
    const landing = user.user_type === 'Web' ? (process.env.WEB_LANDING || '/') : '/desk';
    const result = await completeLogin(user, { landing, remember: !!tx.remember });
    if (result.mfa_locked) return this.#oauthFinish(tx, { ok: false, reason: 'mfa_locked' });
    if (result.mfa_required) return this.#oauthFinish(tx, { ok: false, reason: 'mfa_required' });
    return this.#oauthFinish(tx, { ok: true, landing });
  }

  /**
   * POST /auth/oauthProviders (public) — enabled providers for the login-form
   * buttons; never exposes secrets.
   */
  async publicActionOauthProviders() {
    return this.success('ok', { providers: await this.#oauthProviders(), notify: false });
  }

  async #oauthProviders() {
    const providers = [];
    for (const key of providerKeys()) {
      try {
        const cfg = await loadProviderConfig(key);
        if (cfg) providers.push({ provider: key, label: providerLabel(key) });
      } catch (err) {
        console.error(`[auth/oauthProviders] ${key} check failed:`, err?.message);
      }
    }
    return providers;
  }

  /**
   * POST /auth/me (public) — session display info for the website top-nav.
   * The login JWT is httpOnly, so this is the client's read-only bridge.
   */
  async publicActionMe() {
    let session = null;
    try {
      session = await loopar.auth.award();
    } catch (_e) {
      session = null;
    }

    if (!session?.name) {
      return this.success('ok', { logged: false, notify: false });
    }

    return this.success('ok', {
      logged: true,
      name: session.name,
      email: session.email,
      avatar: session.avatar,
      profile_picture: session.profile_picture || null,
      user_type: session.user_type || null,
      notify: false,
    });
  }

  async #makeAction(form, fn) {
    this.client = "form";
    this.entry = "auth"; // bare auth form (no desk chrome)
    form = await loopar.newDocument(form, this.data);
    if (this.hasData()) {
      return await fn(form);
    } else {
      const meta = await form.__meta__();
      // Login: the OAuth buttons ship with the first render, so the card
      // doesn't grow (and jump) when they would arrive from a later fetch.
      if (form.__ENTITY__?.name === 'Login') meta.oauthProviders = await this.#oauthProviders();
      return await this.render(meta);
    }
  }
}