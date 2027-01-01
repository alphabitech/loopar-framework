'use strict';

import {KnexORM, addQueryProbe, setBusinessClock} from 'db-env';
import { instantToWall, wallToInstant } from './global/wall-time.ts';
import { debugCollector } from './debug/collector.ts';
import { installTenantLogPrefix, onTenantLog } from './server/tenant-log-prefix.ts';
import { debuggerRowsOf } from './logging/debugger-logs.ts';
import { testRuns } from './debug/test-runner.ts';
import * as Helpers from "./global/helper.ts";
import * as dateUtils from "./global/date-utils.ts";
import Auth from './auth/Auth.ts';
import { Document } from './loopar/document.ts';
import type { ThrowOptions } from './loopar/builder.ts';
import { listFilters, listPage, listSort } from './document/list-state.ts';
import { tailwinInit } from './loopar/tailwindbase.ts';
import { Server } from './server/server.ts';
import { warmAndSignalReady } from './server/warm-boot.ts';
import { tenantRegistry } from './server/tenant-registry.ts';
import { broadcast, clustered, onCluster, startSiblings } from './cluster/cluster.ts';
import { fileManage } from './file-manage.ts';
import { cookieManager, sessionManager, getTenant, getRequest, requestContext } from './server/router/request-context.ts';
import { markdownRenderer } from "markdown";
import {EmailService} from "./email.ts"
import { cacheManager } from './cache/cache-manager.ts';
import { RealtimeManager } from './realtime/RealtimeManager.ts';
import { HookManager } from "./HookManager.ts";
import { setupDocumentHistory } from "./document/document-history.ts";
import { setupReferentialIntegrity } from "./document/referential-integrity.ts";
import { setupGrantGuard } from "./auth/grant-guard.ts";
import { setupDocumentLifecycle } from "./document/document-lifecycle.ts";
import { setupComments } from "./document/comment.ts";
import { setupNotifications } from "./global/notifications.ts";
import { StorageManager } from "./global/storage/index.ts";
import { hashPassword, isArgon2, verifyArgon2 } from './auth/password-hash.ts';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { tenant } from '../bin/tenant/tenant-builder.ts';
import { deriveSecretKey, encryptSecret, decryptSecret, isEncryptedSecret } from './global/secrets.ts';
import { migratePlaintextSecrets } from './global/secrets-migration.ts';
import { __ } from './global/i18n.ts';

const sha1 = (text: string) => crypto.createHash('sha1').update(text).digest('hex');


export class Loopar extends Document {
  /** Comments on documents (core/document/comment.ts, set up in the constructor). */
  declare comments: ReturnType<typeof setupComments>;
  declare notifications: { send(opts: Record<string, any>): Promise<any>; ownerOf(document: string, name: string): Promise<any> };
  /** The app being installed, or false. */
  #installingApp: string | false = false;
  deskMenu = []
  pathRoot = process.cwd();
  markdownRenderer = markdownRenderer;
  //renderMarkdownSSR
  utils = Helpers;
  __INSTALLED_APPS__ = undefined
  /** Initialized (a refs rebuild from now on is a change the other cores must follow). */
  declare __READY__?: boolean;
  /** Following another core's change (not announced back). */
  declare __SYNCING__?: boolean;
  declare _announceTimer?: ReturnType<typeof setTimeout> | null;
  hookManager = new HookManager();

  constructor() {
    super();
    
    this.ORM = KnexORM;
    this.dateUtils = dateUtils;
    this.server = new Server();
    this.db = new this.ORM();
    this.storage = new StorageManager();

    setupDocumentHistory(this, KnexORM);
    // Lifecycle first: a locked record is refused before its references are read.
    setupDocumentLifecycle(KnexORM);
    setupReferentialIntegrity(KnexORM);
    // Nobody gives roles or grants beyond their own (auth/grant-guard.ts).
    setupGrantGuard(KnexORM);
    setupComments(this);
    setupNotifications(this);
  }

  hook(document, event, callback) {
    this.hookManager.register(document, event, callback);
  }

  /** `room:action` (the action is after the LAST colon: rooms may hold one, e.g. `user:x`), or a bare action (room `__global__`). */
  emit(event, payload = null) {
    const at = event.lastIndexOf(":");
    const [room, action] = at > 0 ? [event.slice(0, at), event.slice(at + 1)] : ["__global__", event];
    this.emitTo(room, action, payload);
  }

  /** Sends `action` to everyone in `room` of this tenant, stamped with the acting user. */
  emitTo(room, action, payload = null) {
    const data = {
      ...(payload && typeof payload === 'object' ? payload : { data: payload }),
      user: this.auth?.user() ?? null,
    };
    RealtimeManager.emit(this.tenantId, room, action, data);
  }

  /**
   * Bring a tenant instance to life and plug it into the core. The tenant does
   * NOT start a server — it rides the core's (booted by startCore()). Only
   * called by getOrCreateTenantInstance when a tenant connects.
   *
   * @param {object}  opts
   * @param {string}  opts.tenantId
   * @param {string?} opts.appsBasePath
   */
  async init({
    tenantId,
    appsBasePath,
  }){
    this.hookManager.attach(this.ORM);
    this.tenantId = tenantId;
    this.tenantPath = this.makePath(this.pathRoot, "sites", tenantId);
    this.pathCore = `${process.cwd()}/packages/loopar`
    this.id = "loopar-" + sha1(tenantId);
    this.appsBasePath = appsBasePath;

    // Register this instance so the `loopar` proxy can resolve requests for
    // this tenant to it (see the registry at the bottom of the file).
    registerTenantInstance(tenantId, this);

    await this.#resolveJwtSecret();
    await this.#resolveSecretKey();

    this.auth = new Auth(
      this.authTokenName,
    );

    await this.initialize();
    this.__READY__ = true;
  }

  /**
   * Several cores: this tenant's refs or config changed here (an app install
   * or update, an entity definition applied…). The other cores read them again
   * (see onCluster('tenant:changed') below). Coalesced: an install rebuilds many
   * times; one notice once it settles.
   */
  announceChange() {
    if (!clustered() || !this.__READY__ || this.__SYNCING__) return;
    if (this._announceTimer) clearTimeout(this._announceTimer);
    this._announceTimer = setTimeout(() => {
      this._announceTimer = null;
      broadcast('tenant:changed', this.tenantId);
    }, 300);
  }

  async initialize() {
    console.log(`......Initializing Loopar....... [${this.id}]` );
    // Schema notices go to the running job's log or the console bar (jobs.ts).
    KnexORM.notice = (await import('./jobs/jobs.ts')).schemaNotice;
    // The ORM translates every date with the Company's zone (db-env business-clock.ts).
    const { businessZoneReady, currentTimeZone, loadRegional } = await import('./server/i18n.ts');
    setBusinessClock({
      toWall: (instant) => instantToWall(instant, currentTimeZone()),
      toInstant: (wall) => wallToInstant(wall, currentTimeZone()),
      ready: businessZoneReady,
    });
    
    await this.buildGlobalEnvironment();
    await this.loadConfig();
    await cacheManager.initialize(this);
    await this.db.initialize();
    await this.build();
    // Known from the start: a script or a job that never loads it writes in it too.
    if (this.__installed__) await loadRegional();
    try {
      await migratePlaintextSecrets(this);
    } catch (error) {
      console.error('[secrets] plaintext migration failed:', error?.message || error);
    }
    
    this.mail = new EmailService()

    await tailwinInit(this.tenantId);

    await this.#bootstrapStorage();
  }

  /**
   * Register every configured storage and choose the active one.
   *
   * All of them, not only the active: each file's mirror records the storage
   * that holds it, and the file is read, changed and deleted there — after
   * the active storage changes too. `System Settings.active_storage` only
   * says where new uploads go. A storage whose page isn't filled in (its
   * `buildDriver()` throws) is left out.
   */
  async #bootstrapStorage() {
    const activeName = await this.#resolveActiveStorageName().catch(() => null);
    const entities = await this.#storageEntities();
    const drivers = [];
    let active = null;

    for (const entity of entities) {
      try {
        const doc = await this.getDocument(entity, null, null, { ifNotFound: null });
        if (!doc) continue;
        const driver = await doc.buildDriver();
        drivers.push(driver);
        if (entity === activeName) active = driver.name;
      } catch (err) {
        if (entity === activeName) {
          console.warn(`[storage] the active storage "${entity}" can't be used (${err?.message || err}); new uploads go to local.`);
        }
      }
    }

    // The storage a control plane lends (storage/inherited.ts): always
    // registered, and where new files go unless the workspace chose its own.
    if (tenant.readTenant(this.tenantId)?.storage) {
      try {
        const { inheritedDriver } = await import('./global/storage/inherited.ts');
        const driver = await inheritedDriver(this.tenantId);
        drivers.push(driver);
        active ??= driver.name;
      } catch (err) {
        console.warn(`[storage] ${this.tenantId}: the control plane's storage can't be used (${err?.message || err}); new uploads go to local.`);
      }
    }

    if (activeName && activeName !== 'Local' && !entities.includes(activeName)) {
      console.warn(`[storage] "${activeName}" is not a storage; new uploads go to local.`);
    }
    this.storage.replace(drivers, active);
  }

  /** Single entities whose document builds a storage driver (Cloudinary, S3 Storage…). */
  async #storageEntities() {
    const names = [];
    for (const ref of Object.values(this.__REFS__ || {})) {
      if (!ref?.is_single) continue;
      const Class = await fileManage.importClass(this.makePath(ref.__ROOT__, ref.__NAME__), false).catch(() => null);
      if (typeof Class?.prototype?.buildDriver === 'function') names.push(ref.__NAME__);
    }
    return names;
  }

  async #resolveActiveStorageName() {
    return (await this.getSettings())?.active_storage || null;
  }

  async applyStorage() {
    await this.#bootstrapStorage();
  }
  
  get authTokenName() {
    return this.id;
  }

  #jwtSecret = null;

  /**
   * Per-tenant JWT signing secret.
   *
   * SECURITY: this used to be `sha1(this.id)`, and `this.id` derives solely
   * from the tenant name — which is public (it's in the domain/URL). Anyone
   * could recompute the secret offline and forge valid tokens for any user.
   *
   * The secret is now random (256 bits), generated once per tenant and
   * persisted to `sites/<tenant>/.env` as JWT_SECRET so it survives restarts
   * (the supervisor injects the core env into process.env on start). Rotating or
   * first-generating it invalidates active sessions — users just log in
   * again.
   */
  get jwtSecret() {
    if (!this.#jwtSecret) {
      throw new Error('[loopar] jwtSecret requested before init() resolved it');
    }
    return this.#jwtSecret;
  }

  async #resolveJwtSecret() {
    // The per-tenant JWT secret lives in the tenant's config (config.json).
    // ensureJwtSecret reads it, or generates + persists a random one on first
    // boot. Never derived from the (public) tenant name.
    try {
      this.#jwtSecret = await tenant.ensureJwtSecret(this.tenantId);
    } catch (err) {
      // Last-resort in-process secret — still strictly better than a
      // publicly derivable one.
      console.warn('[loopar] Could not persist JWT secret for tenant:', err.message);
      this.#jwtSecret = crypto.randomBytes(32).toString('hex');
    }
  }

  #defaultWebApp = null;

  /**
   * The web app rendering the current request. A host mapped in the tenant's
   * `sites` config renders its own app (cached in `webApps` by build());
   * anything else gets System Settings' active web app. Assigned (not
   * computed) by loadConfig via Object.assign, hence the setter.
   */
  get webApp() {
    const site = getTenant()?.webApp;
    const app = site && this.webApps?.[site];
    return app?.name ? app : this.#defaultWebApp;
  }

  set webApp(value) {
    this.#defaultWebApp = value;
  }

  /** Web app of the request's website domain, or null on the main domain. */
  get requestSite() {
    return getTenant()?.webApp || null;
  }

  /**
   * Theme stylesheet for the current request: the web app's own theme
   * (sites/<tenant>/themes/<app>.css, written by App.save) when it has one,
   * else the tenant theme from System Settings.
   */
  themeCssPath() {
    // A domain mapped to an app that isn't installed here renders the default
    // web app (see `webApp`), so it must get the default theme too.
    const site = getTenant()?.webApp;
    const app = (site && this.webApps?.[site]?.name) || this.#defaultWebApp?.name;
    if (app) {
      const own = this.makePath(this.tenantPath, 'themes', `${app}.css`);
      if (fs.existsSync(own)) return own;
    }
    return this.makePath(this.tenantPath, 'theme.css');
  }

  #secretKey = null;

  /**
   * Per-tenant key for reversible field secrets (see global/secrets.ts).
   * LOOPAR_SECRET_KEY (process env) takes precedence, salted per tenant;
   * otherwise a random key persisted in sites/<tenant>/config.json.
   * No in-process fallback: a key that changes on restart would make every
   * stored secret unreadable, so failing loudly is the safer outcome.
   */
  async #resolveSecretKey() {
    const master = process.env.LOOPAR_SECRET_KEY;
    this.#secretKey = master
      ? deriveSecretKey(master, this.tenantId)
      : deriveSecretKey(await tenant.ensureSecretKey(this.tenantId));
  }

  #requireSecretKey() {
    if (!this.#secretKey) throw new Error('[loopar] secret key requested before init() resolved it');
    return this.#secretKey;
  }

  encryptSecret(plain) {
    return encryptSecret(plain, this.#requireSecretKey());
  }

  decryptSecret(value) {
    return decryptSecret(value, this.#requireSecretKey());
  }

  isEncryptedSecret(value) {
    return isEncryptedSecret(value);
  }

  // The core's server, shared by every tenant instance (assigned at creation).
  #server: Server = {} as Server;

  validateGitRepository(appName, repository) {
    if (!this.gitRepositoryIsValid(repository)) {
      this.throw(`The app ${appName} does not have a valid git repository`);
    }
  }

  /**
   * Tenant id for the current request (from AsyncLocalStorage). Outside a
   * request (boot, jobs) it falls back to `this.tenantId` — undefined on the
   * tenant-less core. Prefer this over `loopar.tenantId` in request paths.
   */
  get requestTenantId() {
    return getTenant()?.name ?? this.tenantId;
  }

  /**
   * Per-tenant cloud secrets, read from the ACTIVE tenant's config.json (the
   * proxy resolves `this` to the request's tenant). These used to live in the
   * tenant PROCESS env; in the core model there's one shared process, so they
   * must be read per-tenant from disk.
   */
  get installToken() {
    try { return tenant.readTenant(this.tenantId)?.installToken || null; }
    catch { return null; }
  }

  get cloudVerifier() {
    let c: { verifierUrl?: string; verifierToken?: string } = {};
    try { c = tenant.readTenant(this.tenantId)?.cloud || {}; } catch { /* none */ }
    return { url: c.verifierUrl || null, token: c.verifierToken || null };
  }

  get cookie() {
    return cookieManager;
  }

  get workspace(){
    return getRequest()?.__WORKSPACE_NAME__;
  }

  /** Page of `document`'s list, from the current request URL (see document/list-state.js). */
  getPage(document){
    return listPage(document);
  }

  /** Sort of `document`'s list (`{ field, dir }` or null), from the current request URL. */
  getSort(document){
    return listSort(document);
  }

  /** Filters of `document`'s list, from the current request URL (see document/list-state.js). */
  getQ(document: string, options?: Record<string, unknown>){
    return listFilters(document, options);
  }

  get session() {
    return sessionManager;
  }

  set server(server) {
    this.#server = server;
  }

  get server() {
    return this.#server;
  }

  set installingApp(app) { this.#installingApp = app }
  get installingApp() { return this.#installingApp }
  get installing() { return !!this.#installingApp }

  gitRepositoryIsValid(repository) {
    const regex = new RegExp(/^(((https?\:\/\/)(((([a-zA-Z0-9][a-zA-Z0-9\-\_]{1,252})\.){1,8}[a-zA-Z]{2,63})\/))|((ssh\:\/\/)?git\@)(((([a-zA-Z0-9][a-zA-Z0-9\-\_]{1,252})\.){1,8}[a-zA-Z]{2,63})(\:)))([a-zA-Z0-9][a-zA-Z0-9\_\-]{1,36})(\/)([a-zA-Z0-9][a-zA-Z0-9\_\-]{1,36})((\.git)?)$/);
    return regex.test(repository);
  }

  get installedApps(){
    this.__INSTALLED_APPS__ ??= fileManage.getConfigFile("installed-apps");
    return this.__INSTALLED_APPS__
  }

  async setApp(app) {
    await fileManage.setConfigFile('installed-apps', {...this.installedApps, ...app});
    this.__INSTALLED_APPS__ = fileManage.getConfigFile("installed-apps");
  }

  async unsetApp(app){
    const installedApps = this.installedApps;
    delete installedApps[app];
    await fileManage.setConfigFile('installed-apps', installedApps);
  }

  async hash (plain){
    if (!plain) return null;
    return hashPassword(plain);
  };

  async verifyHash(plain, stored){
    if (!plain || !stored) return false;
  
    try {
      if (isArgon2(stored)) {
        return await verifyArgon2(plain, stored);
      }

      return sha1(plain) === stored;
    } catch (e) {
      console.error('[verifyHash] Error:', e.message);
      return false;
    }
  };

  #dbConfig = null;

  getDbConfig() {
    if (this.#dbConfig) return this.#dbConfig;
   
    this.#dbConfig = fileManage.getConfigFile('db.config');
    return this.#dbConfig;
  }

  async setDbConfig(config) {
    this.#dbConfig = config;
    return await fileManage.setConfigFile('db.config', config);
  }

  async systemsSettings() {
    return await this.getDocument("System Settings");
  }

  /**
   * Throw a typed error; the error middleware turns it into the wire response.
   *   status — HTTP status (number). Falls back to a numeric `code`, else 500.
   *   code   — domain identifier ('GIT_ERROR', 'DIRTY', …) or legacy numeric code.
   *   title  — short label for the UI.
   */
  /** Translates `text` into the request's language (see core/global/i18n.ts). */
  __(text, args) {
    return __(text, args);
  }

  throw(error: string | ThrowOptions, redirect: string | null = null): never {
    error = typeof error === 'string' ? { code: 400, message: error } : error
    // Static messages translate here; dynamic ones are passed already
    // translated by the caller: loopar.throw(__("{0} is required", [label])).
    const err: Error & { status?: number; code?: number | string; title?: string; redirect?: string | null; hardRedirect?: boolean; expose?: boolean } = new Error(__(error.message));
    err.status = error.status;
    err.code = error.code;
    err.title = __(error.title);
    err.redirect = redirect;
    // With redirects are always auth / session / csrf failures:
    // force hard reload to discard client state (csrf, user,
    // cached permissions) and do a clean bootstrap.
    err.hardRedirect = redirect ? true : false;
    // Thrown on purpose with a message meant for the user: safe to show even
    // in production (unexpected exceptions get a generic message there).
    err.expose = true;

    // installingApp is NOT reset here: errors thrown and caught inside an
    // install (lookups, optional steps) used to clear it mid-install, so every
    // later entity save ran makeJSON → App.bump → buildInstaller + build().
    // Installer.install()/unInstall() reset it in their own `finally`.
    throw err;
  }

  get currentUser() {
    return this.auth.authUser();
  }

  async getSettings() {
    this.systemSettings ??= await this.db.getDoc("System Settings", null, ["*"], { isSingle: 1 });
    return this.systemSettings;
  }

  /**
   * Filesystem roots that back `/assets/{visibility}/` URLs.
   *
   * `Server#exposePublicDirectories` mounts a static file handler on these
   * (in this order) so the framework can serve user-uploaded files
   * regardless of which scope they belong to. The asset middleware
   * uses the same list to locate mirror `.meta.json` files for assets
   * whose binary lives in a remote driver (Cloudinary / Reference).
   *
   * Single source of truth — if you add a new scope (e.g. plugins),
   * extend this method and both the static dispatcher and the
   * middleware pick it up automatically.
   */
  getAssetRoots(visibility = 'public') {
    const uploadPath = 'uploads';
    const roots = [
      this.makePath(this.pathRoot, visibility),
      this.makePath(this.pathRoot, uploadPath, visibility),
      this.makePath(this.tenantPath, visibility),
      this.makePath(this.tenantPath, uploadPath, visibility),
    ];
    if (this.__installed__ && this.installedApps) {
      for (const app of Object.keys(this.installedApps)) {
        roots.push(this.makePath(this.pathRoot, 'apps', app, uploadPath, visibility));
      }
    }
    return roots;
  }

  /**
   * Path where an asset's binary AND its mirror live, given the
   * asset's `app` scope. Returns:
   *   apps/{app}/uploads/{visibility}/     when scoped to an app
   *   {tenant}/uploads/{visibility}/       otherwise
   *
   * Mirror files (`.meta.json`) and physical binaries (when the
   * driver is local) live side-by-side under this path so a single
   * directory tree contains everything Loopar knows about an asset.
   */
  getAssetPath({ app, visibility = 'public' }: { app?: string | null; visibility?: string } = {}) {
    const uploadPath = 'uploads';
    if (app && app.length > 0) {
      return this.makePath(this.pathRoot, 'apps', app, uploadPath, visibility);
    }
    return this.makePath(this.tenantPath, uploadPath, visibility);
  }

  /**
   * Extracts method names that start with "action" from a class,
   * walking up the prototype chain but stopping at BaseController
   * to avoid including framework-level actions.
   *
   * Returns names without the "action" prefix, lowercased first char.
   * e.g. "actionCreate" → "create"
   *
   */
  extractControllerMethods(ControllerClass, diff?: string): string[] {
    const actions = new Set<string>();
    let proto = ControllerClass.prototype;
    let isOwner = true;
    let currentFilter = null;
  
    while (
      proto &&
      (!diff || proto.constructor?.name !== diff) &&
      proto !== Object.prototype
    ) {
      for (const key of Object.getOwnPropertyNames(proto)) {
        const descriptor = Object.getOwnPropertyDescriptor(proto, key);

        if (!descriptor || descriptor.get || descriptor.set) continue;
        if (typeof descriptor.value !== 'function') continue;
  
        if (key.startsWith('publicAction') && key.length > 12) {
          actions.add(key);
        } else if (key.startsWith('privateAction') && key.length > 13) {
          if (isOwner) actions.add(key);
        } else if (key.startsWith('action') && key.length > 6) {
          const name = key.charAt(6).toLowerCase() + key.slice(7);
          if (isOwner) {
            actions.add(key);
          } else if (currentFilter === null || currentFilter.includes(name)) {
            actions.add(key);
          }
        }
      }
  
      const thisInherited = proto.constructor?.inheritedActions ?? null;
  
      if (isOwner) {
        currentFilter = thisInherited;
      } else if (thisInherited !== null) {
        currentFilter = currentFilter === null
          ? thisInherited
          : currentFilter.filter(a => thisInherited.includes(a));
      }
  
      proto   = Object.getPrototypeOf(proto);
      isOwner = false;
    }
  
    return [...actions];
  }
}

const instances = new Map<string, Loopar>();
const initInFlight = new Map<string, Promise<Loopar>>();
const coreInstance = new Loopar();

/** How many tenants are loaded in this process (initialized instances). */
export const tenantInstanceCount = () => instances.size;

export function registerTenantInstance(tenantId: string, instance: Loopar) {
  instances.set(tenantId, instance);
}

/** Initialized instance for a tenant, or null (does not create). */
export function getTenantInstance(tenantId: string): Loopar | null {
  // Still initializing → not usable yet (see getOrCreateTenantInstance).
  if (initInFlight.has(tenantId)) return null;
  return instances.get(tenantId) || null;
}

/**
 * Boot the CORE server — the generator. Starts HTTP + Vite + realtime + the
 * per-request tenant-resolution middleware, WITHOUT loading any tenant.
 * After this, requests are served per-tenant via the proxy; a Host with no
 * active tenant simply gets nothing (the tenant must be turned On).
 */
export async function startCore() {
  // Debugger collector (requests, SQL, logs, errors): only the serving core
  // records — tests and CLI scripts that import loopar never install it.
  // Live stream to the Debugger page: the tenant's `debug` socket channel,
  // joined only by users allowed to open the Debugger (see server.js canJoin).
  const debugStream = {
    wants: (tenant) => RealtimeManager.hasListeners(tenant, 'debug'),
    publish: (tenant, action, payload) => RealtimeManager.emit(tenant, 'debug', action, payload),
    tenants: () => tenantRegistry.all().map((t) => t.name),
  };
  // Stamp console output with the tenant it belongs to (the TUI filters the
  // core's log files on it). Before the Debugger's capture, which wraps it.
  installTenantLogPrefix();
  // The Debugger's live Logs: each tenant message as it is written to the files.
  onTenantLog((tenant, message) => {
    for (const row of debuggerRowsOf(message)) debugCollector.publishLog(tenant, row);
  });
  debugCollector.install({
    addQueryProbe,
    resolveUser: () => loopar.auth?.user?.() ?? null,
    stream: debugStream,
  });
  testRuns.stream = debugStream;

  await coreInstance.server.initialize();

  // Several cores (config/core.json `instances`): the primary starts the
  // others now, so they warm up while it does (see cluster/cluster.ts).
  const siblings = startSiblings();

  // Scheduled jobs of the apps (apps/<app>/jobs.ts), per connected tenant.
  import("./global/scheduler.ts")
    .then(({ scheduler }) => scheduler.start())
    .catch((err) => console.warn(`⚠️  Scheduler not started: ${err.message}`));

  // Connect active tenants and preload their apps' server code, then tell
  // the supervisor this core is ready (see warm-boot.ts).
  await warmAndSignalReady({
    server: coreInstance.server,
    getOrCreateTenantInstance,
    appsBasePath: coreInstance.appsBasePath,
    siblings,
  });

  return coreInstance;
}

/**
 * Get-or-create an initialized instance for a tenant (plug it into the core),
 * deduping concurrent callers so two simultaneous first-requests don't
 * double-init. This is how a tenant "connects" to the running core.
 */
export async function getOrCreateTenantInstance(tenantId: string, { appsBasePath }: { appsBasePath?: string } = {}): Promise<Loopar> {
  // In-flight FIRST. `init()` registers the instance in `instances` on its
  // very first line — long before initialize() finishes — so looking at
  // `instances` first handed every concurrent request a HALF-initialized
  // tenant: DB flags still undefined → the system middleware read "needs
  // install" → redirect to /loopar/system/install → (by then ready, a
  // "spent" page) → /desk. That is the random "landing on Desk as if after
  // a login" seen after every core restart (nodemon) or tenant re-init.
  if (initInFlight.has(tenantId)) return initInFlight.get(tenantId);

  const existing = instances.get(tenantId);
  if (existing) return existing;

  const p = (async () => {
    const inst = new Loopar();
    inst.server = coreInstance.server;

    // Run init INSIDE an AsyncLocalStorage context for this tenant.
    // Framework internals (db-env's connector, fileManage, tailwind…) resolve
    // paths and config through the `loopar` proxy — without this context the
    // proxy would fall back to the tenant-less core and the new tenant would
    // initialize against the wrong (missing) folder.
    // (init registers the instance in `instances` on its first line, so the
    // proxy resolves to `inst` for everything after that.)
    await requestContext.run({ tenant: { name: tenantId } }, () =>
      inst.init({ tenantId, appsBasePath })
    );
    return inst;
  })();

  initInFlight.set(tenantId, p);
  try {
    return await p;
  } catch (err) {
    instances.delete(tenantId);
    throw err;
  } finally {
    initInFlight.delete(tenantId);
  }
}

/** Unplug a tenant from the core (force a fresh re-init on next request), in every core. */
export function evictTenantInstance(tenantId: string) {
  broadcast('tenant:evict', tenantId);
  return instances.delete(tenantId);
}

/** The same, in this core only (another core asked for it). */
export function evictTenantInstanceHere(tenantId: string) {
  return instances.delete(tenantId);
}
onCluster('tenant:evict', (tenantId: string) => { instances.delete(tenantId); });

/**
 * Another core changed this tenant's refs or config: read them again here —
 * the installed apps, the refs (from the definition files), loopar.config
 * (desk menu, flags), the columns of every table, the permissions. A tenant
 * this core hasn't loaded yet needs nothing: it boots fresh when asked for.
 */
onCluster('tenant:changed', async (tenantId: string) => {
  const inst = instances.get(tenantId);
  if (!inst?.__READY__) return;
  inst.__SYNCING__ = true;
  try {
    await requestContext.run({ tenant: { name: tenantId } }, async () => {
      inst.__INSTALLED_APPS__ = undefined;
      inst.db?.invalidateColumnsCache?.();
      await inst.buildRefs();
      await inst.loadConfig();
      const { PermissionManager } = await import('./auth/PermissionManager.ts');
      await PermissionManager.refreshHere({ actions: true });
    });
  } finally {
    inst.__SYNCING__ = false;
  }
});

function resolveActiveInstance() {
  const name = getTenant()?.name;
  if (name) {
    const inst = instances.get(name);
    if (inst) return inst;
  }
  return coreInstance;
}

// Per-instance cache of bound methods so `loopar.fn` keeps a stable identity
// within a tenant (and we don't rebind on every access).
const boundMethodCache = new WeakMap();

function boundMethod(inst, prop, fn) {
  let perInstance = boundMethodCache.get(inst);
  if (!perInstance) {
    perInstance = new Map();
    boundMethodCache.set(inst, perInstance);
  }
  let bound = perInstance.get(prop);
  if (!bound) {
    bound = fn.bind(inst);
    perInstance.set(prop, bound);
  }
  return bound;
}

export const loopar = new Proxy(coreInstance, {
  get(_target, prop, _receiver) {
    const inst = resolveActiveInstance();
    // Receiver is the real instance so private-field getters resolve.
    const value = Reflect.get(inst, prop, inst);
    // Bind methods to the real instance so `this.#private` works even though
    // callers hold the proxy. Non-function props (db, storage, utils…) pass
    // through untouched.
    return typeof value === 'function' ? boundMethod(inst, prop, value) : value;
  },
  set(_target, prop, value) {
    const inst = resolveActiveInstance();
    return Reflect.set(inst, prop, value, inst);
  },
  has(_target, prop) {
    return Reflect.has(resolveActiveInstance(), prop);
  },
  getPrototypeOf() {
    return Reflect.getPrototypeOf(resolveActiveInstance());
  },
  getOwnPropertyDescriptor(_target, prop) {
    const inst = resolveActiveInstance();
    const desc = Reflect.getOwnPropertyDescriptor(inst, prop);
    if (desc) desc.configurable = true; // Proxy invariant vs the fixed target
    return desc;
  },
  ownKeys() {
    return Reflect.ownKeys(resolveActiveInstance());
  },
});