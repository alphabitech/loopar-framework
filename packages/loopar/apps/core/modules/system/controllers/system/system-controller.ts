'use strict'

import { assertOffered } from "../../../../../../core/document/app-visibility.ts";
import crypto from "node:crypto";
import { loopar, fileManage, BaseController, PermissionManager, tenant } from "loopar";
import { safeReturnPath } from "../../../../../../core/global/router-utils.ts";
import { isPrivateIp } from "../../../../../../core/global/storage/upload-guard.ts";
import { testServerConnection } from "db-env";
import { connectionFromInstallData } from "../../../../../../core/global/install-connection.ts";
import { installSiteFromTemplate, defaultSiteName, readAppHeader } from "../../forms/installer/template.ts";
import { startJob, getJob, publicJob, listJobs } from '../../../../../../core/jobs/jobs.ts';
import { broadcast, onCluster } from '../../../../../../core/cluster/cluster.ts';

/**
 * Sign-in after the install wizard. The browser that submitted the install
 * sends a random nonce; only its hash is kept here, by job id. When the job
 * has finished, that browser trades job id + nonce for the Administrator's
 * session (System/claimLogin): once, within a few minutes. The job id alone
 * (public, it reads the progress) is worth nothing; the nonce never leaves
 * that browser nor appears in the job. Memory only: a restart drops it and
 * the wizard falls back to the login page. With several cores every one
 * keeps the claims (the claim may reach another core than the install).
 */
const LOGIN_CLAIMS = new Map();
onCluster('login-claims:set', ([jobId, claim]) => { LOGIN_CLAIMS.set(jobId, claim); });
onCluster('login-claims:spend', (jobId: string) => { LOGIN_CLAIMS.delete(jobId); });
const CLAIM_TTL_MS = 5 * 60 * 1000;
const NONCE_RE = /^[a-f0-9]{64}$/;
// Wait before retrying a failed automatic update (see #autoUpdateJob).
const AUTO_UPDATE_RETRY_MS = 5 * 60 * 1000;
const hashNonce = (nonce) => crypto.createHash('sha256').update(String(nonce)).digest('hex');

/**
 * Setup actions. They are `publicAction*` so the bootstrap pages (the install
 * wizard and update) work before any user exists. Once the system is
 * installed they are revoked (see `revokedPublicActions`) — for System and
 * every subclass (App Manager).
 */
const SETUP_ACTIONS = ['testConnection', 'install', 'update'];

/** App folder names only: no path separators, no `..`. */
const APP_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

export default class SystemController extends BaseController {
  client = "form";
  entry = "installer";
  // `job`: progress of a setup job (install/update), read by its id — stays public.
  static publicActions = ['testConnection', 'install', 'update', 'reinstall', 'job', 'claimLogin'];

  constructor(props) {
    super(props);
  }

  // Default landing after a setup action. It used to be always /auth/login:
  // for a user who is already logged in (the usual case after an update)
  // the login page bounces to /desk — the "update → lands on Desk" redirect.
  redirect(route = loopar.auth.user() ? '/desk' : '/auth/login', opts: Record<string, any> = {}) {
    return super.redirect(route, { hard: true, ...opts });
  }

  /**
   * `?redirect=` forwarded by the update page (set by the system middleware
   * when it detoured the user there). undefined → the controller's default
   * landing (System: desk/login; App Manager: its own view).
   */
  postSetupDestination() {
    const back = safeReturnPath(this.query?.redirect);
    if (!back) return undefined;
    return loopar.auth.user() ? back : `/auth/login?redirect=${encodeURIComponent(back)}`;
  }

  /**
   * Before installation the setup actions are public (the installer has no
   * user yet; INSTALL_TOKEN still gates the first install). After it they
   * used to stay reachable by ANYONE over RPC — `/System/update` reinstalled the framework,
   * `/System/install` installed any app: the "spent page" redirect only
   * covers GET pages and `isSystemRpc` lets System RPCs through the system
   * middleware. Revoked once installed:
   *   - testConnection → no `actionTestConnection` exists → 404, like any missing action.
   *   - install / update → `actionInstall` / `actionUpdate` below: normal
   *     auth + CSRF, plus an explicit install-manager check.
   */
  revokedPublicActions() {
    const base = super.revokedPublicActions();
    return loopar.__installed__ ? [...base, ...SETUP_ACTIONS] : base;
  }

  async actionInstall() {
    await this.assertCanManageInstalls();
    return await this.publicActionInstall();
  }

  async actionUpdate() {
    await this.assertCanManageInstalls();
    return await this.publicActionUpdate();
  }

  async assertCanManageInstalls() {
    // Mutations only — validateCsrf exempts GET, and `update` needs no body.
    const method = String(this.method || '').toUpperCase();
    if (method === 'GET' || method === 'HEAD') {
      loopar.throw({ code: 404, message: `The action action${loopar.utils.Capitalize(this.action)} not found.` });
    }

    // PermissionManager grants every `publicAction*` to everyone (System:install
    // is in its public set), so can(doc, 'install') is always true. Gate on the
    // non-public `reinstall` permission — same capability: manage app installs.
    const user = loopar.auth.user();
    if (user !== 'Administrator' && !PermissionManager.can(this.document, 'reinstall', user)) {
      loopar.throw({ code: 403, message: 'You do not have permission to perform this action' });
    }
  }

  #safeAppName(name) {
    const appName = String(name ?? '').trim();
    if (!APP_NAME_RE.test(appName)) {
      loopar.throw({ code: 400, title: 'Bad Request', message: `Invalid app name "${appName}".` });
    }
    return appName;
  }

  // ---- Pre-install setup gate ------------------------------------------------
  // Before a tenant is installed, `connect`/`install` are public so the setup
  // wizard works with no user yet. That left a fresh tenant reachable over a
  // public IP open to takeover by whoever POSTed first. The gate below closes
  // it WITHOUT touching the browser wizard:
  //   - local / LAN origin on the tenant's .localhost address -> allowed, no
  //     token (dev installs).
  //   - anything else (public IP, or a public domain from any IP) -> a valid
  //     install token is required. The token
  //     rides in the install link the CLI/TUI prints; opening that link drops
  //     a short-lived setup cookie, so the wizard's own POSTs carry it with no
  //     hand-typing. After install the actions are revoked and it goes inert.

  #setupCookieName() {
    return `loopar_setup_${loopar.tenantId || 'default'}`;
  }

  #clientIp() {
    return this.req?.ip
      || this.req?.socket?.remoteAddress
      || '';
  }

  #isLocalRequest() {
    return isPrivateIp(String(this.#clientIp()).replace(/^::ffff:/, ''));
  }

  #tokensMatch(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    try { return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)); }
    catch { return false; }
  }

  #providedSetupToken() {
    return (
      this.req?.headers?.['x-install-token'] ||
      this.query?.install_token ||
      loopar.cookie.get(this.#setupCookieName()) ||
      ''
    );
  }

  #hasValidSetupToken() {
    const expected = loopar.installToken || '';
    return !!expected && this.#tokensMatch(String(this.#providedSetupToken()), expected);
  }

  /** On a setup GET carrying a valid `?install_token`, remember it in a cookie. */
  #captureSetupToken() {
    if (loopar.__installed__) return;
    const token = this.query?.install_token;
    const expected = loopar.installToken || '';
    if (token && expected && this.#tokensMatch(String(token), expected)) {
      loopar.cookie.set(this.#setupCookieName(), expected, {
        httpOnly: true,
        path: '/',
        maxAge: 30 * 60 * 1000, // 30 min: long enough to finish the wizard
      });
    }
  }

  /**
   * Once the framework is installed the token is spent: drop it from the
   * tenant config (and the setup cookie) so an old link can't reopen setup
   * if the database is ever wiped. The Tenant Manager mints a fresh one on
   * demand when a new install link is needed.
   */
  async #scrubSetupToken({ cookie = true }: Record<string, any> = {}) {
    if (!loopar.__installed__ || !loopar.installToken) return;
    try {
      await tenant.saveTenant({ NAME: loopar.tenantId, INSTALL_TOKEN: '' });
      // In a background job the response is gone: the cookie just expires
      // (30 min), and with the token emptied it opens nothing meanwhile.
      if (cookie) loopar.cookie.set(this.#setupCookieName(), '', { httpOnly: true, path: '/', maxAge: 0 });
    } catch (e) {
      console.warn(`[setup] Could not scrub install token for ${loopar.tenantId}: ${e.message}`);
    }
  }

  /**
   * The request came in on a local address of the tenant (<name>.localhost).
   * A public domain is never "local", whatever the client IP says: behind a
   * tunnel or a proxy on this machine every visitor arrives from loopback.
   */
  #isLocalHost() {
    return tenant.isLocalDomain(String(this.req?.hostname || '').toLowerCase());
  }

  #assertSetupOrigin() {
    if (loopar.__installed__) return;
    if (this.#hasValidSetupToken()) return;
    if (this.#isLocalRequest() && this.#isLocalHost()) return;
    loopar.throw({
      code: 403,
      title: 'Forbidden',
      message: 'This workspace can only be set up from its own machine (on its .localhost address) or with a valid install link.',
    });
  }

  /**
   * A tenant that was installed and now needs an update (schema drift after
   * a deploy) is not a fresh tenant: the wizard must not run over it — it
   * would point the tenant at a new, empty database with a new Administrator.
   */
  #assertNotInstalledBefore(reinstall) {
    if (reinstall || this.getAppName() !== 'loopar') return;
    if (loopar.__installed__ || !loopar.__wasInstalled__) return;
    loopar.throw({
      status: 409,
      code: 'NEEDS_UPDATE',
      title: 'Install',
      message: 'This workspace is already installed and needs an update, not a new install.',
    });
  }

  /**
   * Install wizard, step "Database": can these credentials reach the server?
   * Nothing is written — the connection is saved only by the install itself,
   * so the engine can be changed freely until then.
   */
  async publicActionTestConnection() {
    this.#assertSetupOrigin();
    const result = await testServerConnection(connectionFromInstallData(this.data) || {});
    if (!result.ok) {
      loopar.throw({
        status: 503,
        code: 'DB_UNREACHABLE',
        title: 'Database connection',
        message: `Could not connect to the database server: ${result.error}`,
      });
    }
    return this.success('Connection successful');
  }

  getAppName() {
    return this.#safeAppName(this.query.app_name || "loopar");
  }

  async getInstallerModel(appName?: string, data = this.data) {
    appName = this.#safeAppName(appName || this.getAppName());
    // installer.ts or installer.js: importClass resolves the extension.
    const installerRoute = loopar.makePath('apps', appName, 'installer')

    const Installer = await fileManage.importClass(installerRoute, false);

    if (Installer) return new Installer(data);
    return await loopar.newDocument("Installer", { ...data, app_name: appName });
  }

  async unInstallApp(appName, data: Record<string, any> = {}, reinstall = false) {
    const model = await this.getInstallerModel(appName, data);
    model.app_name ??= appName || this.getAppName();
    
    if (loopar.__installed__ && await loopar.appStatus(model.app_name) === 'installed' && !reinstall) {
      loopar.throw({ status: 409, title: 'Conflict', message: 'App already installed, please refresh the page' });
    }

    // Asked from a desk: a managed workspace installs only what it is offered.
    if (!reinstall) await assertOffered(model.app_name, readAppHeader(model.app_name));
    await model.install(reinstall);
  }

  async publicActionInstall(reinstall = false) {
    this.#captureSetupToken();
    if (this.hasData()) {
      // Pre-install, remote clients need the install token; local/LAN don't.
      // Once installed, unInstallApp's "already installed / role" guard takes
      // over and this is inert.
      this.#assertSetupOrigin();
      this.#assertNotInstalledBefore(reinstall);
      // `connection=current`: the wizard kept the connection already saved
      // for this tenant (provisioned / pre-seeded db.config), so its db_*
      // fields are not a new connection to apply.
      const { login_nonce: loginNonce, ...input } = this.data || {};
      const data = this.query?.connection === 'current'
        ? Object.fromEntries(Object.entries(input).filter(([k]) => !k.startsWith('db_')))
        : input;
      const appName = this.getAppName();
      if (loopar.__installed__ && !reinstall && await loopar.appStatus(appName) === 'installed') {
        loopar.throw({ status: 409, title: 'Conflict', message: 'App already installed, please refresh the page' });
      }

      // The install runs as a background job: an install with integrity
      // checks can outlast any HTTP timeout (Node cuts requests at 5 min) and
      // a cut request read as a failed install that had actually finished.
      // The caller follows the job: the wizard and the Update page poll
      // `System/job`, cloud provisioning too (tenant-ops installTenant).
      const job = this.#setupJob({
        title: `${reinstall ? 'Update' : 'Install'} ${appName}`,
        redirect: '/desk',
        run: async () => {
          await this.unInstallApp(appName, data, reinstall);
          if (appName === "loopar" && !reinstall && data.template) {
            await this.#createSiteFromSetup(data);
          }
          await this.#scrubSetupToken({ cookie: false });
        },
      });
      // A fresh workspace install from the wizard may sign its browser in.
      if (appName === 'loopar' && !reinstall && NONCE_RE.test(String(loginNonce || '')) && !job.alreadyRunning) {
        this.#registerLoginClaim(job.id, loginNonce);
      }
      return { job };
    } else {
      const model = await loopar.newDocument("Installer", this.data)
      const response = await model.__meta__();
      response.data = { ...(response.data || {}), ...this.#connectionDefaults() };

      return await this.render(response);
    }
  }

  /**
   * Setup with a website template (Loopar Cloud provisioning sends `template`
   * and optionally `site_name`): the site is created from it and becomes the
   * active website. A failure here never undoes the workspace install — the
   * site can be created later from the App Manager.
   */
  async #createSiteFromSetup(data) {
    const template = String(data.template).trim();
    const siteName = String(data.site_name || "").trim() || defaultSiteName(loopar.tenantId);
    try {
      const site = await installSiteFromTemplate(template, siteName, { activate: true });
      console.log(`[setup] site "${site}" created from template "${template}"`);
    } catch (e) {
      console.error(`[setup] could not create a site from template "${template}":`, e?.message || e);
    }
  }

  /**
   * The wizard's "Database" step, prefilled from the saved db.config: engine,
   * host and port, never credentials. `connection_ready` = that config already
   * reaches its server, so the step can be kept as is.
   */
  #connectionDefaults() {
    const current = loopar.getDbConfig() || {};
    return {
      db_dialect: current.dialect || "mysql",
      db_host: current.connection?.host || "localhost",
      db_port: current.connection?.port || "",
      db_user: "",
      db_password: "",
      connection_ready: current.dialect && loopar.DBServerInitialized ? 1 : 0,
    };
  }

  async publicActionUpdate() {
    // Only a mutation starts the update. getAppName() always resolves (it
    // defaults to "loopar"), so branching on it ran the update on every GET
    // of the Update page — the page then got `{ job }` instead of its view.
    const method = String(this.method || '').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      const appName = this.getAppName();
      const model = await this.getInstallerModel();
      model.app_name ??= this.getAppName();

      // Background job, like install: the Update page follows its progress.
      const job = this.#setupJob({
        title: `Update ${appName}`,
        redirect: this.postSetupDestination() || (loopar.auth.user() ? '/desk' : '/auth/login'),
        run: async () => { await model.install(true); },
      });
      return { job };
    } else {
      // The update is mandatory for the workspace to work, so nobody is
      // asked: the first page load that lands here starts it, every visitor
      // sees "updating" and follows the same job until it ends.
      const model = await loopar.newDocument("Update", this.data)
      const response = await model.__meta__();
      response.running_job = await this.#autoUpdateJob();
      // Temporary maintenance, not a page: search engines keep the site
      // indexed and come back later, browsers and proxies don't cache it.
      response.http = { status: 503, headers: { 'Retry-After': '30' } };

      return await this.render(response);
    }
  }

  /**
   * The automatic update of a workspace that needs one. Concurrency: the
   * `app-lifecycle` key lets one install/update run per tenant, so every
   * request that arrives meanwhile (or an App Manager install already in
   * progress) gets the running job instead of starting another.
   * A failed run is not retried on every page load: the next attempt waits
   * AUTO_UPDATE_RETRY_MS. A run that "completed" while the workspace still
   * needs an update reads as failed, so the page doesn't bounce to the desk
   * and back here forever.
   */
  async #autoUpdateJob() {
    const setupJobs = listJobs().filter((j) => j.kind === 'setup' && j.key === 'app-lifecycle');
    // What any visitor may see of a job: no log, no error detail.
    const visible = (job) => {
      const { log, logSize, errorLink, ...rest } = job;
      return { ...rest, error: job.error ? 'The update could not be completed.' : null };
    };

    const running = setupJobs.find((j) => ['queued', 'running'].includes(j.state));
    if (running) return visible(publicJob(running, { withLog: false }));

    const last = setupJobs.find((j) => j.meta?.auto);
    if (last && Date.now() - (last.finishedAt || 0) < AUTO_UPDATE_RETRY_MS) {
      if (last.state === 'completed') {
        console.warn(`[setup] ${loopar.tenantId} still requires an update after job ${last.id} completed`);
      }
      return visible({ ...publicJob(last, { withLog: false }), state: 'failed', error: true });
    }

    const model = await this.getInstallerModel('loopar', {});
    model.app_name ??= 'loopar';
    const job = startJob({
      kind: 'setup',
      title: 'Update loopar',
      key: 'app-lifecycle',
      meta: { auto: true },
      run: async () => {
        await model.install(true);
        return { redirect: '/desk' };
      },
    });
    console.log(`[setup] automatic update of ${loopar.tenantId} ${job.alreadyRunning ? 'already running' : 'started'} (job ${job.id})`);
    return visible(job);
  }

  /** A setup job (install/update): where the browser goes when it ends travels in its result. */
  #setupJob({ title, redirect, run }) {
    return startJob({
      kind: 'setup',
      title,
      // One install/update at a time per tenant (shared with the App Manager).
      key: 'app-lifecycle',
      run: async () => {
        await run();
        return { redirect };
      },
    });
  }

  #registerLoginClaim(jobId, nonce) {
    const now = Date.now();
    for (const [id, claim] of LOGIN_CLAIMS) {
      if (now - claim.at > CLAIM_TTL_MS * 6) LOGIN_CLAIMS.delete(id);
    }
    const claim = { hash: hashNonce(nonce), tenant: loopar.tenantId ?? null, at: now };
    LOGIN_CLAIMS.set(jobId, claim);
    broadcast('login-claims:set', [jobId, claim]);
  }

  /**
   * The install wizard's browser, once its install job has finished, gets
   * the Administrator's session: job id + the nonce it sent with the install.
   * One attempt (right or wrong, the claim is spent), within CLAIM_TTL_MS of
   * the job's end, only in this tenant. Anything else: sign in with the password.
   */
  async publicActionClaimLogin() {
    const jobId = String(this.body?.job || this.data?.job || '');
    const nonce = String(this.body?.nonce || this.data?.nonce || '');
    const claim = LOGIN_CLAIMS.get(jobId);
    LOGIN_CLAIMS.delete(jobId);
    broadcast('login-claims:spend', jobId);

    const job = getJob(jobId);
    const valid = !!claim && !!job
      && claim.tenant === (loopar.tenantId ?? null)
      && job.kind === 'setup' && job.state === 'completed'
      && !!job.finishedAt && Date.now() - job.finishedAt <= CLAIM_TTL_MS
      && NONCE_RE.test(nonce) && this.#tokensMatch(hashNonce(nonce), claim.hash);

    const user = valid ? await loopar.db.getDoc('User', 'Administrator') : null;
    if (!user) {
      loopar.throw({ code: 403, title: 'Sign in', message: 'Sign in with your password to continue.' });
    }

    loopar.auth.login(user);
    return { signed_in: true };
  }

  /**
   * Progress of a setup job. Public: the wizard has no user yet. The job id —
   * a random UUID only the caller that started the install received — is what
   * lets it be read, and only setup jobs of this tenant are served.
   * `?log=0` leaves the log out (provisioning only needs the state).
   */
  async publicActionJob() {
    const job = getJob(this.query?.id || this.body?.id);
    if (!job || job.kind !== 'setup' || job.tenant !== (loopar.tenantId ?? null)) {
      loopar.throw({ code: 404, title: 'Job', message: 'This job is no longer available (it may have ended before a restart).' });
    }
    const withLog = !['0', 'false'].includes(String(this.query?.log ?? '1'));
    // The automatic update's id is handed to every visitor of the workspace:
    // its log and error details are for the Administrator only.
    if (job.meta?.auto && loopar.auth.user() !== 'Administrator') {
      const { error, errorLink, ...rest } = publicJob(job, { withLog: false });
      return { job: { ...rest, error: error ? 'The update could not be completed.' : null } };
    }
    return { job: publicJob(job, { withLog }) };
  }

  async actionReinstall() {
    return await this.publicActionInstall(true);
  }

  async actionUninstall(): Promise<unknown> {
    const app = await loopar.getDocument("App", this.data.app_name);
    await app.unInstall();
    return this.refresh('view');  
  }
}