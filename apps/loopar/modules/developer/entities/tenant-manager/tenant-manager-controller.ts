
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import {BaseController, loopar, tenant} from 'loopar';
import { describeProcess, restartCoreProcess } from 'loopar/bin/process-manager';
import { coreEnv, setCoreMode } from 'loopar/core/config/core-config';
import { distIsReady } from 'loopar/core/server/runtime-mode';
import { getJob, canSeeJob, publicJob } from 'loopar/core/jobs/jobs';
import { tenantApps, tenantAppDependents, startTenantAppsJob, type AppAction } from './tenant-apps.ts';
import { enqueueBuild, enqueueInstall, enqueueActivate, getBuildStatus, setEmitter } from '../../build-service.ts';

setEmitter((event, payload) => loopar.emit(event, payload));

export default class TenantManagerController extends BaseController {
  unRestrictedActions = ["list", "create", "update"]
  constructor(props){
    super(props);
  }

  async beforeAction(){
    const test = await super.beforeAction();

    if(!test || !tenant.isControlPlane(loopar.tenantId)) loopar.throw({ status: 403, title: 'Forbidden', message: 'Access restricted' })
  }

  async getTenant(name = this.name) {
    return await loopar.getDocument("Tenant Manager", name, null);
  }

  async actionCoreStatus() {
    return { status: 200, success: true, mode: coreEnv() };
  }

  async actionCoreDev()  { return this.#applyCoreMode('development'); }
  async actionCoreProd() { return this.#applyCoreMode('production'); }

  #applyCoreMode(mode) {
    if (mode === 'production' && !distIsReady()) {
      return loopar.throw('No production build found. Deploy (or run `bun run build`) before switching to production.');
    }
    const applied = setCoreMode(mode).nodeEnv;

    // Deferred restart so THIS response reaches the browser before the core
    // reloads (the Desk itself is served by the core). The supervisor performs
    // the restart, so the current process can safely schedule its own.
    setTimeout(() => {
      restartCoreProcess().catch((e) => console.error('[core] not restarted:', e?.message || e));
    }, 600);

    return this.success(`Core → ${applied}. Restarting… (tenants briefly disconnect)`, {
      notify: { type: 'warning' },
    });
  }

  // ---- The tenant's apps (the form's Apps tab) --------------------------------

  #appsTenant() {
    // Changes only by POST: a GET carries no CSRF check.
    if (['GET', 'HEAD'].includes(String(this.method || '').toUpperCase())) loopar.throw({ code: 404, message: 'Not found' });
    const name = String(this.name || this.query?.name || '');
    if (!tenant.tenantNames().includes(name)) loopar.throw({ code: 404, message: `Tenant ${name}: not found` });
    return name;
  }

  async #startApps(action: AppAction, apps: string[], options = {}) {
    return { job: await startTenantAppsJob(this.#appsTenant(), action, apps, options) };
  }

  #appName() {
    const app = String(this.body?.app || '').trim();
    if (!app) loopar.throw({ status: 400, title: 'Apps', message: 'Choose an app.' });
    return app;
  }

  async actionApps() { return await tenantApps(this.#appsTenant()); }

  async actionInstallApp() { return await this.#startApps('install', [this.#appName()]); }

  async actionUpdateApp() { return await this.#startApps('update', [this.#appName()]); }

  /** Everything the tenant's database is behind on, requirements first. */
  async actionUpdateApps() {
    const { outdated } = await tenantApps(this.#appsTenant());
    if (!outdated.length) loopar.throw({ status: 409, title: 'Apps', message: 'Its apps are up to date.' });
    return await this.#startApps('update', outdated);
  }

  async actionUninstallApp() {
    return await this.#startApps('uninstall', [this.#appName()], { cascade: [true, 1, '1', 'true'].includes(this.body?.cascade) });
  }

  async actionAppDependents() { return { dependents: await tenantAppDependents(this.#appsTenant(), this.#appName()) }; }

  async actionJob() {
    const job = getJob(this.query?.id || this.body?.id);
    if (!canSeeJob(job)) loopar.throw({ code: 404, title: 'Job', message: 'This job is no longer available (it may have ended before a restart).' });
    return { job: publicJob(job) };
  }

  /** Destination for opening a tenant from the list (desk or install link). */
  async actionOpenUrl() {
    const tenant = await this.getTenant();
    if (!tenant) loopar.throw({ code: 404, message: `Tenant ${this.name}: not found` });
    return { status: 200, success: true, url: await tenant.openUrl() };
  }

  /** Can the server of a migration target be reached? (nothing is written) */
  async actionTestDbConnection() {
    const result = await (await this.getTenant()).testDbConnection(this.body || {});
    return { status: 200, success: true, ...result };
  }

  /** Start moving the tenant's database to another engine (or a test run of it). */
  async actionMigrateDatabase() {
    const job = await (await this.getTenant()).migrateDatabase(this.body || {});
    return { status: 200, success: true, job };
  }

  /** The tenant's current/last migration (or backup) job. */
  async actionMigrationStatus() {
    const tenant = await this.getTenant();
    return { status: 200, success: true, job: tenant.migrationJob(), db: tenant.dbEngine() };
  }

  async actionReset(){
    return await this.makeAction("reset");
  }

  async actionDestroy(){
    return await this.makeAction("destroy");
  }

  async actionStart(){
    return await this.makeAction("start");
  }

  async actionStop(){
    return await this.makeAction("stop");
  }

  async actionRestart(){
    return await this.makeAction("restart");
  }

  async actionReload(){
    return await this.makeAction("reload");
  }

  /** Is `bun loopar build watch` keeping build/staging as the code is? Without it, what is there may be old, or nothing. */
  async #stagingIsFresh() {
    const watcher = await describeProcess('build-watch').catch(() => null);
    return watcher?.status === 'online'
      && ['client', 'server'].every((part) => fs.existsSync(path.join(loopar.pathRoot, 'build/staging', part)));
  }

  /** Deploy: the watcher's build when it runs (fast), a full one otherwise. */
  async actionActivate() {
    if (!await this.#stagingIsFresh()) return await this.actionBuild();
    const res = enqueueActivate({
      cwd: loopar.pathRoot,
      initiator: loopar.tenantId,
    });
    return {
      status: 200,
      success: true,
      build: res.build,
      queue: res.queue,
      notify: {
        type: res.queued ? 'info' : 'warning',
        message: res.queued
          ? 'Activating latest build (deploying staging snapshot)…'
          : 'An activation is already in progress.',
      },
    };
  }

  async actionInstall() {
    const res = enqueueInstall({
      cwd: loopar.pathRoot,
      initiator: loopar.tenantId,
    });
    return {
      status: 200,
      success: true,
      build: res.build,
      queue: res.queue,
      notify: {
        type: res.queued ? 'info' : 'warning',
        message: res.queued
          ? 'Installing dependencies (bun install)…'
          : 'An install is already in progress.',
      },
    };
  }

  async actionBuild() {
    const scope =
      (this.body && this.body.app) ||
      (this.query && this.query.app) ||
      'all';

    const res = enqueueBuild({
      scope,
      cwd: loopar.pathRoot,
      initiator: loopar.tenantId,
    });

    let type = 'info';
    let message;
    if (res.queued) {
      message = scope === 'all'
        ? "Build started — you'll be notified when it finishes."
        : `Build for "${scope}" queued — you'll be notified when it finishes.`;
    } else {
      type = 'warning';
      message = {
        ALREADY_RUNNING: 'A build is already in progress.',
        ALREADY_QUEUED: `A build for "${scope}" is already queued.`,
        COVERED_BY_FULL: 'A full build is already in progress; it covers this app.',
      }[res.reason] || 'A build is already in progress.';
    }

    return {
      status: 200,
      success: true,
      build: res.build,
      queue: res.queue,
      notify: { type, message },
    };
  }

  async actionBuildStatus() {
    return {
      status: 200,
      success: true,
      ...getBuildStatus(),
    };
  }

  async makeAction(action){
    const tenant = await this.getTenant();
    const r = await tenant[action]();

    return this.success(
      r ? `${this.name}.${action} completed successfully` :
        `${this.name}.${action} failed`,
      { 
        notify: { 
          type: r ? ["stop", "restart", "reset", "destroy"].includes(action) ? "warning" : "success" : "error" 
        }
      }
    )
  }
}