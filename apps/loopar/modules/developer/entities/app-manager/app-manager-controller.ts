
'use strict';

import { SystemController, loopar, tenant } from 'loopar';

import { pullApp, pushApp, commitApp, discardApp, publishApp, statusApp, getDiff, cloneRepo, switchVersion, getCwdForApp, fetchApp } from './git-actions.ts';
import { listVersions, headSource, installedSources } from 'loopar/apps/core/modules/system/forms/installer/app-source';
import { onOwnerTenant } from 'loopar/core/auth/source-lock';
import { enqueueBuild, enqueueInstall, setEmitter, getBuildStatus } from '../../build-service.ts';
import { checkBuild } from 'loopar/bin/build-inputs';
import { restartCoreProcess } from 'loopar/bin/process-manager';
import { checkCode, assertAppsLoad } from 'loopar/bin/code-check';
import { coreEnv } from 'loopar/core/config/core-config';
import { changedSinceBoot } from 'loopar/core/server/loaded-code';
import { assertOffered, chooseVisibility } from 'loopar/core/document/app-visibility';
import { librariesState, prepareLibrariesInstall, markLibrariesInstalled } from 'loopar/core/document/app-libraries';
import { removeAppFromServer } from './app-removal.ts';
import { listGitAccounts } from './git-accounts.ts';
import AppManager from './app-manager.ts';
import { createMigration, pendingMigrations } from 'loopar/core/document/app-migrations';
import WorkspaceController from 'loopar/core/controller/workspace-controller';
import { startJob, getJob, listJobs, canSeeJob, publicJob, jobStep, jobSpan } from 'loopar/core/jobs/jobs';
import { publishTemplateDemo, defaultDemoDomain, installedDependents, assertAppLibraries, readAppHeader } from 'loopar/apps/core/modules/system/forms/installer/template';

setEmitter((event, payload) => loopar.emit(event, payload));

const LIST_URL = '/desk/App Manager/list';

/**
 * App Manager is a virtual entity (app-manager.ts builds its rows from the
 * apps on disk): `list` is the inherited one. Install/update/uninstall come
 * from SystemController; git and template actions are below.
 */
export default class AppManagerController extends SystemController {
  // SystemController's public setup actions (the install wizard) must not
  // answer here: a public action wins over the action of the same name, so
  // `job` would serve only setup jobs (404 for app jobs) and `install` /
  // `update` would run the wizard's flow instead of the App Manager's.
  static publicActions = [];
  static revokedPublicActions = ['testConnection', 'install', 'update', 'reinstall', 'job', 'claimLogin'];

  constructor(props) {
    super(props);
  }

  redirect(route = LIST_URL) {
    return super.redirect(route);
  }

  /** Old links (/desk/App Manager/view) land on the list. */
  async actionView() {
    return this.redirect(LIST_URL);
  }

  /** The apps as a list entry (SystemController defaults to the installer form). */
  async actionList() {
    this.client = 'list';
    this.entry = 'list';
    const result = await super.actionList();
    // A refresh (preloaded) answers with rows only: the graph needs its apps too.
    if (this.preloaded == true) result.dependencies = AppManager.graph(await AppManager.headers());
    return result;
  }

  /**
   * Apps aren't opened as records here (editing lives on the cards): a page
   * visit — a GET, or the desk's navigation fetch, which is a POST carrying
   * `workspace` — lands on the list. Other POSTs stay SystemController's.
   */
  async actionUpdate() {
    const isGet = ['GET', 'HEAD'].includes(String(this.method || '').toUpperCase());
    if (isGet || this.query?.workspace) return this.redirect(LIST_URL);
    return await super.actionUpdate();
  }

  // ---- Install / update / uninstall as background jobs ----------------------
  // The request answers at once with the job; its progress travels over
  // realtime (core/jobs). Integrity checks make installs long: nothing waits
  // on an HTTP request any more, and a closed tab doesn't stop the work.

  async actionInstall() {
    return await this.#appJob('install');
  }

  async actionReinstall() {
    return await this.#appJob('update');
  }

  async actionUninstall() {
    return await this.#appJob('uninstall');
  }

  /**
   * A new, empty data migration for an app (development): the file to fill
   * in with what to do with the existing data. It runs on each tenant at the
   * app's next update (core/document/app-migrations.ts).
   */
  async actionNewMigration() {
    await this.assertCanManageInstalls();
    const appName = this.#requireAppName();
    const description = String(this.body?.description || '').trim();
    if (!description) loopar.throw({ status: 400, title: 'Data migration', message: 'Describe what the migration does.' });
    const created = createMigration(appName, { description });
    return {
      file: `apps/${appName}/migrations/${created.name}`,
      notice: `Created apps/${appName}/migrations/${created.name}: write its up() and ship it with the app's next version.`,
    };
  }

  /** The app's migrations this tenant hasn't applied yet. */
  async actionMigrations() {
    await this.assertCanManageInstalls();
    return { pending: await pendingMigrations(this.#requireAppName()) };
  }

  /** The desk's menu after an app job: the page redraws its sidebar without reloading. */
  async actionDeskMenu() {
    return await WorkspaceController.deskMenu();
  }

  /** The installed apps that need this one (uninstall order): the client offers the cascade. */
  async actionDependents() {
    await this.assertCanManageInstalls();
    return { dependents: await installedDependents(this.#requireAppName()) };
  }

  /**
   * Install / update the app's own libraries (apps/<app>/package.json) on this
   * server — once for every tenant: they belong to the code, not to a site.
   * The server owner's tenant runs it (source-lock), like pull. A build follows
   * when the app has client code, so the libraries reach the browser.
   */
  async actionLibraries() {
    await this.assertCanManageInstalls();
    const appName = this.#requireAppName();
    const prepared = prepareLibrariesInstall(appName);
    const before = librariesState(appName).state;

    const q = enqueueInstall({
      cwd: prepared.cwd,
      initiator: loopar.tenantId,
      scope: `libraries:${appName}`,
      title: `${before === 'missing' ? 'Install' : 'Update'} libraries of ${appName}`,
      immutable: prepared.immutable,
      onSuccess: () => markLibrariesInstalled(appName),
    });
    if (!q.queued) {
      loopar.throw({ status: 409, title: 'Libraries', message: `The libraries of "${appName}" are already being installed.` });
    }

    const notes = [
      ...prepared.notes,
      prepared.shadowing.length
        ? `${prepared.shadowing.join(', ')} also ${prepared.shadowing.length > 1 ? 'exist' : 'exists'} in the framework: the app gets its own copy (a peerDependency may have been meant).`
        : '',
      prepared.hasClient ? 'Then build (App Manager asks for it) so they reach the browser.' : 'Reload the core to use them on the server.',
    ].filter(Boolean);

    return { job: q.job, libraries: prepared.libraries, notes };
  }

  /**
   * Remove the app from the server: its folder (code, libraries) goes, for
   * every tenant. Only when no tenant has it installed and its code is safe
   * in its remote (clean and pushed). Server owner's tenant only (source-lock).
   */
  async actionRemove() {
    await this.assertCanManageInstalls();
    const appName = this.#requireAppName();
    const job = startJob({
      kind: 'app',
      title: `Remove ${appName} from the server`,
      key: 'app-lifecycle',
      meta: { app: appName, action: 'remove' },
      run: async () => {
        await removeAppFromServer(appName);
        jobStep(`${appName} removed from the server`);
        return { app: appName, action: 'remove' };
      },
    });
    return { job };
  }

  async #appJob(action) {
    await this.assertCanManageInstalls();
    const appName = this.#requireAppName();
    const data = { ...(this.data || {}) };
    const title = { install: 'Install', update: 'Update', uninstall: 'Uninstall' }[action];

    // The app's libraries (and its requirements') belong to the server, not
    // to this tenant: refused here, before the job, with what is missing.
    // The installer checks it again for every other way in (provisioning…).
    if (action === 'install') await assertOffered(appName, readAppHeader(appName));
    if (action !== 'uninstall') await assertAppLibraries(appName);

    // Uninstalling an app others need: only as an explicit cascade (the
    // client asked, listing them), never by surprise.
    const dependents = action === 'uninstall' ? await installedDependents(appName) : [];
    const cascade = dependents.length > 0 && [true, 1, '1', 'true'].includes(data.cascade);
    if (dependents.length && !cascade) {
      loopar.throw({
        status: 409, code: 'APP_HAS_DEPENDENTS', title: 'Uninstall',
        message: `"${appName}" can't be uninstalled: ${dependents.map((d) => `"${d}"`).join(', ')} ${dependents.length > 1 ? 'require' : 'requires'} it.`,
      });
    }

    const job = startJob({
      kind: 'app',
      title: cascade
        ? `${title} ${appName} and ${dependents.length} dependent app${dependents.length > 1 ? 's' : ''}`
        : `${title} ${appName}`,
      // One install/update/uninstall at a time per tenant.
      key: 'app-lifecycle',
      meta: { app: appName, action, ...(cascade ? { cascade: dependents } : {}) },
      run: async () => {
        if (action === 'uninstall') {
          // Dependents first (deepest first), the app last; each its share of the bar.
          const order = [...dependents, appName];
          for (const [i, name] of order.entries()) {
            if (order.length > 1) jobSpan((i * 100) / order.length, ((i + 1) * 100) / order.length);
            const app = await loopar.getDocument('App', name);
            await app.unInstall();
          }
        } else {
          await this.unInstallApp(appName, data, action === 'update');
        }
        jobStep(`${title} of ${appName} finished`);
        // The framework itself: the browser reloads to pick up the new code.
        return { app: appName, action, reload: appName === 'loopar' };
      },
    });

    return { job };
  }

  /** Offer the app to managed workspaces, or not ('' = as its repository is). The control plane decides. */
  async actionVisibility() {
    await this.assertCanManageInstalls();
    if (!tenant.isControlPlane(loopar.tenantId)) loopar.throw({ status: 403, title: 'Apps', message: 'The control plane decides which apps are offered.' });
    const appName = this.#requireAppName();
    const value = String(this.body?.visibility || '');
    if (!['', 'public', 'private'].includes(value)) loopar.throw({ status: 400, title: 'Apps', message: 'Choose public, private or automatic.' });
    if (!readAppHeader(appName)) loopar.throw({ code: 404, message: `App ${appName}: not found` });
    chooseVisibility(appName, (value || null) as 'public' | 'private' | null);
    return this.success(value === 'private' ? `Managed sites no longer see "${appName}".`
      : value === 'public' ? `Managed sites can install "${appName}".` : `"${appName}" follows its repository again.`);
  }

  /** A background job of this tenant: its owner or the Administrator may follow it. */
  async actionJob() {
    const job = getJob(this.query?.id || this.body?.id);
    if (!canSeeJob(job)) {
      loopar.throw({ code: 404, title: 'Job', message: 'This job is no longer available (it may have ended before a restart).' });
    }
    return { job: publicJob(job) };
  }

  /** The user's jobs still running in this tenant (the list reopens their progress). */
  async actionJobs() {
    const user = loopar.auth.user();
    return { jobs: listJobs({ user, active: true }).map((j) => publicJob(j, { withLog: false })) };
  }

  /**
   * Publish demo (template host tenant only): installs the template as it is,
   * when it isn't yet, and serves it on its own domain. Updating the template
   * (pull + Update) updates the demo.
   */
  async actionPublishDemo() {
    const { template, domain } = { ...(this.query || {}), ...(this.body || {}) };
    const host = String(domain || '').trim().toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$|^[a-z0-9.-]+\.localhost$/.test(host)) {
      loopar.throw({ status: 400, title: 'Publish demo', message: `Enter the demo's domain (e.g. ${defaultDemoDomain(template)}).` });
    }
    await publishTemplateDemo(template, host);
    return this.success(`Demo of "${template}" published on ${host}.`);
  }

  /** Get App: clones with the user's Git Account so private repos work on servers too. */
  async actionClone() {
    const { git_repo } = this.body || {};
    if (!git_repo || !String(git_repo).trim()) loopar.throw('Enter the repository URL of the app.');

    const installer = await loopar.newDocument('Installer');
    if (await installer.clone(String(git_repo).trim(), cloneRepo)) {
      return this.redirect();
    }
  }

  async actionPull() {
    const app_name = this.#requireAppName();
    const result = await pullApp(app_name);

    const changesNote = result.files_changed
      ? ` ${result.files_changed} file(s) changed.`
      : ' Already up to date.';

    const applyNote = await this.#applyNote(result);

    return await this.success(result, {
      notify: {
        type: 'success',
        message: `Pulled ${app_name}.${changesNote}${applyNote}`
      }
    });
  }

  /**
   * How new code on disk (pull, version switch) reaches the sites: a build
   * only when it changes what the live one was made of, else a reload. Neither
   * runs on the spot — the App Manager offers one once the apps are in.
   */
  async #applyNote(result) {
    if (!(result.files_changed > 0 || result.needs_restart) || coreEnv() !== 'production') return '';
    const { state } = await checkBuild(loopar.pathRoot);
    return state === 'current'
      ? ' No build needed: reload when your apps are in.'
      : ' Build when your apps are in.';
  }

  /**
   * The App Manager's banner: whether the code on disk needs a build or just a
   * reload, the installed apps that don't work with it, and the build running
   * now. In development the source is served as
   * it is: nothing waits.
   */
  async actionBuildPending() {
    await this.assertCanManageInstalls();
    const { build } = getBuildStatus();
    if (coreEnv() !== 'production') return { build, pending: { state: 'current', changes: [] }, reload: [], problems: [] };
    const reload = changedSinceBoot(loopar.pathRoot);
    const pending = await checkBuild(loopar.pathRoot);
    // Only when there is something to put live.
    const waits = reload.length > 0 || pending.state === 'outdated';
    const { problems } = waits ? await checkCode(loopar.pathRoot) : { problems: [] };
    return { build, pending, reload, problems };
  }

  /** The operator saw which apps fail and goes ahead anyway. */
  #forced() { return [true, 1, '1', 'true'].includes(this.body?.force); }

  /** New code goes live for every site: not if it breaks an installed app (loopar/bin/code-check). */
  async #assertAppsLoad() {
    try { await assertAppsLoad(loopar.pathRoot); }
    catch (e) { loopar.throw({ status: e.status || 500, code: e.code, title: 'Not put live', message: e.message }); }
  }

  /** Reload the core so it runs the server code on disk (no build: server owner's tenant, source-lock). */
  async actionReloadCore() {
    await this.assertCanManageInstalls();
    if (!this.#forced()) await this.#assertAppsLoad();
    // After this answer reaches the browser: the core that sends it is the one replaced.
    setTimeout(() => { restartCoreProcess({ force: true }).catch((e) => console.error('[reload] core restart failed:', e)); }, 600);
    return this.success('Reloading the core with the new code…', { notify: { type: 'info' } });
  }

  /** One full build for everything pulled since the last one (server owner's tenant, source-lock). */
  async actionBuild() {
    await this.assertCanManageInstalls();
    const force = this.#forced();
    if (!force) await this.#assertAppsLoad();
    const q = enqueueBuild({ scope: 'all', cwd: loopar.pathRoot, initiator: loopar.tenantId, force });
    if (!q.queued && q.reason === 'ALREADY_RUNNING') {
      loopar.throw({ status: 409, title: 'Build', message: 'A full build is already running.' });
    }
    return { job: q.job || null };
  }

  /**
   * The app's versions (its `<app>@<version>` tags), where its code is now
   * (latest branch, or pinned to a version) and what this tenant's database
   * was installed from.
   */
  async actionVersions() {
    await this.assertCanManageInstalls();
    const app_name = this.#requireAppName();
    const { isFramework } = getCwdForApp(app_name);
    return {
      app_name,
      is_framework: isFramework,
      can_switch: onOwnerTenant(),
      versions: await listVersions(app_name),
      head: await headSource(app_name),
      installed: installedSources()[app_name] || null,
    };
  }

  /**
   * Move the app's code to a version (`target` = its tag) or back to the
   * latest one (`target` = "latest"). The code is the server's, shared by its
   * tenants: each one then aligns its database with Update / Rollback.
   */
  async actionSwitchVersion() {
    await this.assertCanManageInstalls();
    // The code is the server's: one tenant brings it (pull, version) and
    // builds it; the others only install, update or uninstall — always, not
    // only under the production source lock.
    if (!onOwnerTenant()) {
      loopar.throw({
        status: 403, code: 'NOT_OWNER_TENANT', title: 'Versions',
        message: "An app's version is chosen on the server owner's tenant (control plane or template host): it changes the code for every site. Here, align this site with Update / Rollback.",
      });
    }
    const app_name = this.#requireAppName();
    const target = (this.body && this.body.target) || (this.query && this.query.target);
    if (!target) loopar.throw({ status: 400, title: 'Versions', message: 'Choose a version.' });

    const result = await switchVersion(app_name, String(target));
    const applyNote = await this.#applyNote(result);
    const alignNote = result.needs_restart
      ? ` Then align this site's database with ${result.pinned ? 'Rollback / Update' : 'Update'} (v${result.version}).`
      : '';

    return await this.success(result, {
      notify: { type: 'success', message: `${result.message}${applyNote}${alignNote}` },
    });
  }

  async actionPush() {
    const app_name = this.#requireAppName();
    const result = await pushApp(app_name);

    if (result.noop) {
      return await this.success(result, { notify: { type: 'info', message: result.message } });
    }

    return await this.success(result, {
      notify: {
        type: 'success',
        message: `Pushed ${app_name} (${result.pushed} commit${result.pushed === 1 ? '' : 's'}).`
      }
    });
  }

  /** `push`: push right after committing (the commit and its version tag). */
  async actionCommit() {
    const app_name = this.#requireAppName();
    const input = { ...(this.query || {}), ...(this.body || {}) };
    const message = input.message;
    const push = loopar.utils.trueValue(input.push);

    const result = await commitApp(app_name, message);

    if (result.noop) {
      return await this.success(result, { notify: { type: 'info', message: result.message } });
    }

    const committed = `${result.files_committed} file${result.files_committed === 1 ? '' : 's'}`;
    if (!push) {
      return await this.success(result, {
        notify: { type: 'success', message: `Committed ${app_name} (${committed}). Push when ready.` }
      });
    }

    // The commit stays even if the push fails: say so, so it isn't left behind unnoticed.
    let pushed;
    try {
      pushed = await pushApp(app_name);
    } catch (e) {
      return await this.success({ ...result, push_error: e?.message || String(e) }, {
        notify: { type: 'warning', message: `Committed ${app_name} (${committed}), but the push failed: ${e?.message || e}. Push it when the remote is reachable.` }
      });
    }
    return await this.success({ ...result, pushed: pushed.pushed || 0 }, {
      notify: { type: 'success', message: `Committed and pushed ${app_name} (${committed}).` }
    });
  }

  /**
   * Ask the remotes what they have: fetch each app's origin (at most every few
   * minutes unless `force`) and answer each app's status. `apps`: names to
   * check (default: every app with a repository).
   */
  async actionRemoteCheck() {
    const input = { ...(this.query || {}), ...(this.body || {}) };
    const force = loopar.utils.trueValue(input.force);
    const requested = Array.isArray(input.apps) ? input.apps : String(input.apps || '').split(',').filter(Boolean);
    const names = (requested.length ? requested : (await AppManager.headers()).filter((a) => !a.folder_mismatch && (a.has_git || a.is_framework)).map((a) => a.name))
      .filter((name) => { try { getCwdForApp(name); return true; } catch { return false; } });

    const apps = {};
    await Promise.all(names.map(async (name) => {
      let fetched = false, error = null;
      try {
        fetched = await fetchApp(name, { force });
      } catch (e) {
        error = e?.message || String(e);
      }
      apps[name] = { fetched, error, status: await statusApp(name).catch(() => null) };
    }));
    return { apps };
  }


  async actionDiscard() {
    const app_name = this.#requireAppName();
    const result = await discardApp(app_name);

    await this.unInstallApp(app_name, {}, true);

    return await this.success(result, {
      notify: { type: 'warning', message: result.message }
    });
  }

  async actionPublish() {
    const app_name = this.#requireAppName();
    const input = { ...(this.query || {}), ...(this.body || {}) };

    const result = await publishApp(app_name, {
      account: input.account,
      owner: input.owner,
      repo: input.repo,
      isPrivate: input.private === undefined ? true : loopar.utils.trueValue(input.private),
      remoteUrl: input.remote_url,
      message: input.message || 'Initial commit',
    });

    return await this.success(result, {
      notify: {
        type: 'success',
        message: `${result.created ? 'Created and published' : 'Published'} ${app_name} → ${result.remote_url} (${result.branch}).`
      }
    });
  }

  /** The acting user's git accounts (no tokens) for the Publish dialog. */
  async actionGitAccounts() {
    return { accounts: await listGitAccounts() };
  }

  async actionDiff() {
    return await getDiff(this.#requireAppName());
  }

  async actionStatus() {
    return await statusApp(this.#requireAppName());
  }

  #requireAppName() {
    const app_name = (this.body && this.body.app_name) || (this.query && this.query.app_name);
    if (!app_name) loopar.throw("app_name is required");
    return app_name;
  }
}
