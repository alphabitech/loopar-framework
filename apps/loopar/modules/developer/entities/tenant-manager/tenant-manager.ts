'use strict';

import fs from 'fs';
import {
  BaseDocument,
  tenant,
  loopar,
  evictTenantInstance,
  getTenantInstance,
  getOrCreateTenantInstance,
  tenantRegistry,
} from 'loopar';
import * as tenantOps from "loopar/bin/tenant/tenant-ops";
import { unplugTenant, startMigrationJob, backupJob } from "loopar/core/backup/core-ops";
import { readDbConfig, dialectOf } from "loopar/core/backup/database";
import { MIGRATION_TARGETS, targetConfig } from "loopar/core/db-migration/migrate";
import { connectionFromInstallData } from "loopar";
import { testServerConnection } from "db-env";
import { lentFiles, purgeInherited, storageGrant } from "loopar/core/global/storage/inherited";
import { tenantStorageUsage } from "loopar";
import { includedAI } from "../../../ai/ai-included.ts";
import type definition from './tenant-manager.def.ts';


/**
 * Mail fields of the form: the notification address (editable) and which
 * domains send with credentials from Email Connect (read only). Sender
 * passwords never leave config.json.
 */
function mailFields(app) {
  const senders = Object.entries<any>(app?.mail?.senders || {});
  return {
    notification_email: app?.mail?.notifyTo || '',
    email_senders: senders.length
      ? senders.map(([domain, s]) => `${domain} → ${s.user}${s.connectedAt ? ` (connected ${s.connectedAt})` : ''}`).join('\n')
      : 'Not connected — run Email Connect on the Mail Domain (control app).',
  };
}

const gb = (bytes: number) => `${+(bytes / 1024 ** 3).toFixed(2)} GB`;

/** Who runs the workspace, and where and how much it stores. */
function serviceFields(app) {
  if (!app) return {};
  const { limit, used } = tenantStorageUsage(app.name);
  return {
    managed_by: app.managedBy?.name || '',
    managed_by_url: app.managedBy?.url || '',
    storage_limit: app.limits?.storage_gb || '',
    ai_limit: app.limits?.ai_cents ? app.limits.ai_cents / 100 : '',
    lend_storage: app.storage ? 1 : 0,
    storage_used: `${gb(used)}${limit ? ` of ${gb(limit)}` : ''}${app.storage ? ` · new files go to ${app.storage.entity} of ${app.storage.tenant} (${app.storage.folder})` : ''}`,
  };
}

/** What it used of the AI lent to it (ai/ai-included.ts). */
async function aiUsed(app) {
  if (!app?.ai) return '';
  const used = await includedAI(app.name);
  if (used) return `${used.percent}% ${used.trial ? 'of its trial' : 'this month'}`;
  return app.limits?.ai_cents || app.limits?.ai_trial_cents ? `None: the model for reports and help of ${app.ai.tenant} needs its key and its prices.` : '';
}

const isOn = (v) => [true, 1, '1', 'true'].includes(v);

export default interface TenantManager extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], TenantManager> {} }

export default class TenantManager extends BaseDocument {
  declare port?: number | string;
  constructor(props) {
    super(props);
  }

  async __init__(ifNotFound) {
    if (this.__DOCUMENT_NAME__) {
      const app = tenant.getTenantData(this.__DOCUMENT_NAME__, null);
      if (app || ifNotFound == "new") {
        // Stored config fills the form; values sent by the request (a save)
        // win — spreading __DATA__ last, or the save writes back the old ones.
        this.__DATA__ = {
          id: app?.name,
          domain: app?.domain,
          control_plane: app?.controlPlane ? 1 : 0,
          template_host: app?.templateHost ? 1 : 0,
          user_limit: app?.limits?.users || '',
          ...serviceFields(app),
          ai_used: await aiUsed(app),
          sites: Object.entries(app?.sites || {}).map(([d, a]) => `${d} = ${a}`).join('\n'),
          redirects: Object.entries(app?.redirects || {}).map(([p, to]) => `${p} = ${to}`).join('\n'),
          ...mailFields(app),
          ...Object.fromEntries(Object.entries(this.__DATA__ || {}).filter(([, v]) => v != null)),
        };
        this.__IS_NEW__ = false;
      } else if (ifNotFound === 'throw') {
        loopar.throw({ code: 404, message: `Tenant ${this.__DOCUMENT_NAME__}: not found...` });
      } else if (ifNotFound === "null"){
        return null;
      }
    }

    await super.__init__();
    if (this.__DOCUMENT_NAME__) this.name = this.__DOCUMENT_NAME__;
  }

  get allApps() { return tenant.tenants(); }

  async getStatus() {
    const entry = tenantRegistry.get(this.name);
    return entry?.suspended ? "stopped" : "online";
  }

  /**
   * True when operating on the SAME tenant that serves the current request —
   * you can't suspend/evict the instance you're running inside mid-request.
   */
  #isSelf() {
    return this.name === loopar.tenantId;
  }

  /** Drop the in-process instance so it re-inits now (core-process only). */
  #evict() {
    tenantRegistry.invalidate();
    if (!this.#isSelf()) evictTenantInstance(this.name);
  }

  /**
   * Where the Desk should send the operator when opening this tenant:
   *   - installed (or a local domain, where the setup gate trusts the
   *     origin)  -> its /desk.
   *   - not installed yet on a public domain -> the tokened install link
   *     (token minted on demand), since the setup wizard rejects remote
   *     clients without it.
   * Only reachable through the control-plane controller (authenticated).
   */
  async openUrl() {
    const base = tenant.tenantUrl(this.name);
    const domain = tenant.getTenantData(this.name, null)?.domain || `${this.name}.localhost`;
    if (tenant.isLocalDomain(domain)) return `${base}/desk`;

    let inst = getTenantInstance(this.name);
    if (!inst && tenantRegistry.get(this.name) && !tenantRegistry.get(this.name).suspended) {
      // Online but not booted yet: connect it so we know its install state.
      inst = await getOrCreateTenantInstance(this.name).catch(() => null);
    }

    if (inst?.__installed__) return `${base}/desk`;
    return await tenant.installUrl(this.name);
  }

  async __data__() {
    // Never hand tenant secrets to the form; saveTenant keeps them when absent.
    const { jwtSecret, secretKey, installToken, sites, redirects, controlPlane, templateHost, limits, mail, managedBy, storage, ai, ...data } = tenant.getTenantData(this.name);
    return {
      ...data,
      ...mailFields({ mail }),
      user_limit: limits?.users || '',
      ...serviceFields({ name: this.name, limits, managedBy, storage }),
      ai_used: await aiUsed({ name: this.name, ai, limits }),
      control_plane: controlPlane ? 1 : 0,
      template_host: templateHost ? 1 : 0,
      sites: Object.entries(sites || {}).map(([d, a]) => `${d} = ${a}`).join('\n'),
      redirects: Object.entries(redirects || {}).map(([p, to]) => `${p} = ${to}`).join('\n'),
    };
  }

  async save() {
    await this.validate();

    if (this.__IS_NEW__ && this.allApps.find(a => a.name === this.name)) {
      return loopar.throw({ status: 409, title: 'Conflict', message: 'Tenant already exists, try another name' });
    }

    const stored = tenant.readTenant(this.name);
    await tenant.saveTenant({
      ...await this.rawValues(),
      sites: this.#sitesMap(),
      redirects: this.#redirectsMap(),
      // Other limits (set by a billing app) are kept; an empty value removes this one.
      limits: { ...(stored?.limits || {}), users: this.user_limit, storage_gb: this.storage_limit, ...(this.#aiSent() ? { ai_cents: Math.round(Number(this.ai_limit) * 100) || '' } : {}) },
      ...(this.#aiSent() && Number(this.ai_limit) > 0 && !stored?.ai && !this.#isSelf() ? { ai: { tenant: loopar.tenantId } } : {}),
      managedBy: { name: this.managed_by, url: this.managed_by_url },
      storage: await this.#storage(stored),
      ID: this.id || this.name,
    });
    await tenantOps.refreshRouting();
    this.#evict();
    // The running instance isn't evicted; rebuild so its website cache
    // (loopar.webApps) picks up the new sites now.
    if (this.#isSelf()) await loopar.build();

    return true;
  }

  #aiSent() { return this.ai_limit !== undefined && this.ai_limit !== null; }

  /**
   * The storage lent to the workspace. On: this control plane's S3 Storage, in
   * a folder of its own that never changes. Off: new files stay on this server or in its own storage — those already
   * in the lent one would be out of reach, so it isn't taken back while any is there.
   */
  async #storage(stored) {
    if (this.lend_storage === undefined || this.lend_storage === null) return stored?.storage ?? null;
    if (isOn(this.lend_storage)) {
      if (stored?.storage) return stored.storage;
      if (this.#isSelf() || stored?.controlPlane) loopar.throw('A control plane uses its own storage: set it in its System Settings.');
      try { await (await loopar.getDocument('S3 Storage')).buildDriver(); }
      catch { loopar.throw('Fill in S3 Storage here first (bucket and keys): it is what the workspace would use.'); }
      return storageGrant(this.name, loopar.tenantId, 'S3 Storage');
    }
    if (stored?.storage && lentFiles(this.name) > 0) {
      loopar.throw(`"${this.name}" has files in the storage lent to it: they would be out of its reach. Move or delete them first.`);
    }
    return null;
  }

  async start() {
    await this.validate();
    const wasActive = tenant.readTenant(this.name)?.status === 'active';
    await tenantOps.activate(this.name);
    // A tenant that was already running keeps its instance: dropping it cuts
    // whatever it is doing. Billing webhooks call start() "to be sure" while
    // a new workspace is still installing, and the install lost its database
    // and refs half-way (no Administrator, broken rollback).
    if (wasActive) tenantRegistry.invalidate();
    else this.#evict();
    return true;
  }

  async stop() {
    if (this.#isSelf()) {
      return loopar.throw("You can't suspend the workspace you're currently using.");
    }
    await tenantOps.suspend(this.name);
    evictTenantInstance(this.name);
    tenantRegistry.invalidate();
    return true;
  }

  async restart() {
    await tenantOps.reload(this.name);
    this.#evict();
    return true;
  }

  async reload() {
    return await this.restart();
  }

  validateDomain(domain) {
    if (typeof domain !== "string") return false;
    domain = domain.trim().toLowerCase();

    if (domain.endsWith('.localhost') || domain === 'localhost') {
      return /^(?!-)([a-z0-9-]{1,63}\.)*localhost$/.test(domain);
    }
    return /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/.test(domain);
  }

  async validate() {
    this.#validateControlPlane();
    this.notification_email = String(this.notification_email || '').trim().toLowerCase();
    if (this.notification_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.notification_email)) {
      return loopar.throw(`Invalid notification email "${this.notification_email}".`);
    }
    if (this.__IS_NEW__ && !tenantOps.isTenantName(this.name)) {
      return loopar.throw(`Invalid tenant name "${this.name}". Use letters, numbers, "-" and "_".`);
    }
    if (!this.domain?.trim() && !this.validateDomain(`${this.name}.localhost`)) {
      // No domain = <name>.localhost, which this name can't form.
      return loopar.throw(`"${this.name}" can't be used as a hostname (${this.name}.localhost). Set a Domain for this tenant.`);
    }
    if (this.domain?.trim()) {
      if (!this.validateDomain(this.domain)) {
        return loopar.throw(`Invalid domain "${this.domain.trim()}". Hostnames take letters, numbers and "-" only; set a valid Domain for this tenant.`);
      }
      const conflict = this.allApps.find(
        a => a.domain === this.domain && a.name !== this.name
      );
      if (conflict) {
        return loopar.throw({ status: 409, title: 'Conflict', message: `Domain ${this.domain} is already used by tenant ${conflict.name}` });
      }
    }
    for (const [domain, app] of Object.entries(this.#sitesMap())) {
      if (!this.validateDomain(domain)) loopar.throw(`Invalid website domain "${domain}"`);
      if (!fs.existsSync(loopar.makePath(loopar.pathRoot, 'apps', app, 'installer.json'))) {
        loopar.throw(`Website ${domain}: app "${app}" doesn't exist in apps/.`);
      }
      if (domain === this.domain?.trim().toLowerCase()) {
        loopar.throw(`${domain} is already this tenant's main domain`);
      }
      const owner = this.allApps.find(a =>
        a.name !== this.name && (a.domain === domain || Object.keys(a.sites || {}).includes(domain))
      );
      if (owner) {
        loopar.throw({ status: 409, title: 'Conflict', message: `Domain ${domain} is already used by tenant ${owner.name}` });
      }
    }
    this.#redirectsMap();
    await super.validate();
  }

  /**
   * Granting/revoking the control plane from the Desk: only reachable from a
   * control-plane tenant (controller gate); it can't revoke itself nor the
   * last one, so the server never loses its operator.
   */
  #validateControlPlane() {
    if (this.__IS_NEW__ || this.control_plane === undefined || this.control_plane === null || this.control_plane === '') return;
    const on = [true, 1, '1', 'true'].includes(this.control_plane);
    try { tenantOps.assertControlPlaneChange(this.name, on, { actor: loopar.tenantId }); }
    catch (e) { loopar.throw({ code: 403, title: 'Forbidden', message: e.message }); }
  }

  #hasDomain() { return !!this.domain?.trim(); }

  /**
   * "/path/* = https://target" lines → { path: target }. The path is matched
   * on the primary domain; the request URI is appended to the target.
   */
  #redirectsMap() {
    const redirects = {};
    for (const raw of String(this.redirects || '').split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const at = line.indexOf('=');
      const from = (at < 0 ? '' : line.slice(0, at)).trim();
      const to = (at < 0 ? '' : line.slice(at + 1)).trim().replace(/\/+$/, '');
      if (!from.startsWith('/') || !to) loopar.throw(`Invalid redirect line "${line}". Use: /path/* = https://target`);
      let target;
      try { target = new URL(to); } catch { loopar.throw(`Redirect ${from}: "${to}" isn't a valid URL`); }
      if (!/^https?:$/.test(target.protocol)) loopar.throw(`Redirect ${from}: the target must be http(s)`);
      if (target.host.toLowerCase() === String(this.domain || '').trim().toLowerCase()) {
        loopar.throw(`Redirect ${from} points back to ${target.host} — it would loop`);
      }
      redirects[from] = to;
    }
    return redirects;
  }

  /** "domain = app" lines → { domain: app }. Throws on a malformed line. */
  #sitesMap() {
    const sites = {};
    for (const raw of String(this.sites || '').split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const [domain, app] = line.split('=').map(v => (v || '').trim());
      if (!domain || !app) loopar.throw(`Invalid website line "${line}". Use: domain = web app`);
      sites[domain.toLowerCase()] = app;
    }
    return sites;
  }

  /**
   * Create + turn On from the Desk. Persists the form, activates, and routes
   * the domain to the core — all via the shared ops.
   */
  async initInstance() {
    await this.validate();
    await this.save(); 
    await tenantOps.activate(this.name);
    this.#evict();

    console.log(`\n✅ ${this.name} active — served by the core`);
    console.log(`   ${this.#hasDomain() ? `http://${this.domain}` : `(no domain)`}\n`);
    return true;
  }

  async provision(opts: Record<string, any> = {}) {
    await this.validate();
    const { env = {}, dbConfigFrom = null, activate = false } = opts;

    await tenant.saveTenant({
      ...await this.rawValues(),
      sites: this.#sitesMap(),
      NAME: this.name,
      ID: this.id || this.name,
      STATUS: activate ? 'active' : 'suspended',
      ...env,
    });
    this.__IS_NEW__ = false;

    let dbName = null;
    if (dbConfigFrom) {
      dbName = await tenant.saveDbConfig({ from: dbConfigFrom, to: this.name });
    }

    await tenantOps.refreshRouting();
    this.#evict();

    return { url: tenant.tenantUrl(this.name, { domain: this.domain, port: this.port }), dbName };
  }

  /** Reset/destroy guards: not the workspace serving this request, not the control plane. */
  #assertDisposable(verb) {
    if (this.#isSelf()) {
      return loopar.throw(`You can't ${verb} the workspace you're currently using.`);
    }
    try { tenantOps.assertDisposable(this.name); }
    catch (e) { loopar.throw({ code: 403, title: 'Forbidden', message: e.message }); }
    try { tenantOps.assertStopped(this.name, verb); }
    catch (e) { loopar.throw({ code: 409, title: 'Workspace is running', message: e.message }); }
  }

  /**
   * Disconnect the tenant from its data: drop its database and forget the
   * connection/install state. The tenant stays and opens the setup wizard.
   */
  async reset() {
    this.#assertDisposable('reset');
    await unplugTenant(this.name);   // close its pool before dropping the DB
    await tenantOps.resetTenant(this.name);
    tenantRegistry.invalidate();
    return true;
  }

  /** Teardown — drop the database, remove the site, refresh the edge's routing. */
  async destroy({ removePath = true, purgeFiles = false }: Record<string, any> = {}) {
    this.#assertDisposable('destroy');
    // The files it kept in the lent storage go only when asked: a copy of a
    // workspace restored on another server points to the same ones.
    if (purgeFiles) {
      const removed = await purgeInherited(this.name);
      if (removed) console.log(`[tenant] ${this.name}: ${removed} objects deleted from the lent storage`);
    }
    await unplugTenant(this.name);
    await tenantOps.destroyTenant(this.name, { removePath });
    tenantRegistry.invalidate();
    return true;
  }

  /** The engine the tenant's database runs on (sqlite, postgres, mysql…). */
  dbEngine(name = this.name) {
    try { return dialectOf(readDbConfig(process.cwd(), name)); } catch { return null; }
  }

  /** Target of a migration from the dialog fields (the install wizard's names). */
  #migrationTarget(body) {
    const dialect = String(body.db_dialect || '').trim().toLowerCase();
    if (!MIGRATION_TARGETS.includes(dialect)) {
      loopar.throw(`Choose the engine to move to: ${MIGRATION_TARGETS.join(', ')}.`);
    }
    const { connection } = connectionFromInstallData(body);
    if (!connection.user) loopar.throw('The database user is required.');
    return { dialect, connection, database: String(body.db_name || '').trim() };
  }

  async testDbConnection(body: Record<string, any> = {}) {
    const { dialect, connection } = this.#migrationTarget(body);
    return await testServerConnection({ dialect, connection });
  }

  /**
   * Move this tenant's database to another engine, in the background. Not
   * for the workspace serving this request: it would close itself mid-way.
   * `test` copies, checks and drops the copy without touching the tenant.
   */
  async migrateDatabase(body: Record<string, any> = {}) {
    if (this.#isSelf()) {
      return loopar.throw({ code: 403, title: 'Forbidden', message: "You can't migrate the database of the workspace you're currently using." });
    }
    const target = this.#migrationTarget(body);
    const reach = await testServerConnection(target);
    if (!reach.ok) loopar.throw({ status: 503, title: 'Database connection', message: `Could not connect to the database server: ${reach.error}` });

    const test = [true, 1, '1', 'true'].includes(body.test);
    try {
      // Name check up-front: a bad name fails here, not in the background job.
      return startMigrationJob({ tenant: this.name, target: targetConfig(target), test });
    } catch (e) {
      loopar.throw({ status: e.status || 400, title: 'Database migration', message: e.message });
    }
  }

  migrationJob() {
    return backupJob(this.name);
  }

  /** Every tenant on this server (desk figures: number cards, shortcut counters). */
  async virtualRecords() {
    return await this.#getTenantList();
  }

  async #getTenantList(){
    return tenant.tenantList().map(t => ({
      name: t.name,
      domain: t.domain,
      status: t.online ? "online" : "stopped",
      control_plane: t.controlPlane ? 1 : 0,
      template_host: t.templateHost ? 1 : 0,
      db: this.dbEngine(t.name),
    }));
  }

  async getList({ fields = null, filters = {}, q = null, rowsOnly = false }: Record<string, any> = {}) {
    q ??= {};

    const pagination = {
      page: loopar.getPage(this.__ENTITY__.name),
      pageSize: 10,
      totalPages: 1,
      totalRecords: 0,
      sortBy: "id",
      sortOrder: "asc",
      __ENTITY__: this.__ENTITY__.name
    };

    const listFields = this.getFieldListNames();
    const allRows = await this.#getTenantList();

    const nameFilter = (this.name || "").toLowerCase();
    const filtered = allRows.filter(row =>
      (row.name || "").toLowerCase().includes(nameFilter)
    );

    pagination.totalRecords = filtered.length;
    pagination.totalPages = Math.max(1, Math.ceil(filtered.length / pagination.pageSize));

    if (pagination.page > pagination.totalPages) pagination.page = pagination.totalPages;

    const startIndex = (pagination.page - 1) * pagination.pageSize;
    const rows = filtered.slice(startIndex, startIndex + pagination.pageSize);

    const selfPagination = JSON.parse(JSON.stringify(pagination));

    return Object.assign((rowsOnly ? {} : await this.__meta__()), {
      labels: this.getFieldListLabels(),
      fields: listFields,
      rows: rows.sort((a, b) => Number(b.name === "dev") - Number(a.name === "dev")),
      pagination: selfPagination,
      q
    });
  }
}
