'use strict';

/**
 * The apps of another tenant, from the control plane: what it has installed
 * against the code on this server, and install / update / uninstall there.
 *
 * Every tenant runs in this process, so the same code its own App Manager
 * uses runs here inside its context. The job belongs to the control
 * plane (its user follows it) and locks the other tenant's app operations.
 */

import { loopar, tenant, requestContext, getOrCreateTenantInstance } from 'loopar';
import { startJob, jobSpan, jobStep } from 'loopar/core/jobs/jobs';
import { isRestoring } from 'loopar/core/backup/core-ops';
import { readAppHistory, currentActor } from 'loopar/core/document/app-history';
import { getContext } from 'loopar/core/server/router/request-context';
import { pendingMigrations } from 'loopar/core/document/app-migrations';
import { loadInstaller, installedDependents, assertAppLibraries } from 'loopar/apps/core/modules/system/forms/installer/template';
import AppManager from '../app-manager/app-manager.ts';

const FRAMEWORK = 'loopar';
export type AppAction = 'install' | 'update' | 'uninstall';

const conflict = (message: string, code = 'CONFLICT') => loopar.throw({ status: 409, code, title: 'Apps', message });

/** Run `fn` as tenant `name`: its database, refs and installed apps. */
export async function inTenant<T>(name: string, fn: () => Promise<T>): Promise<T> {
  // Read here, in the operator's own tenant: over there it has no session.
  const { user } = currentActor();
  const operator = getContext()?.tenant ? { tenant: loopar.tenantId, user } : undefined;
  await getOrCreateTenantInstance(name);
  return await requestContext.run({ tenant: { name } as any, operator }, fn);
}

const parts = (v: unknown) => String(v || '0').split('.').map((n) => parseInt(n, 10) || 0);
const isNewer = (a: unknown, b: unknown) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

/** Requirements first: loopar, then each app after the ones it needs. */
export function inOrder<R extends { name: string; requires?: string[] }>(rows: R[]): R[] {
  const byName = new Map(rows.map((r) => [r.name, r]));
  const out = new Set<R>();
  const visit = (row: R | undefined, seen: string[] = []) => {
    if (!row || out.has(row) || seen.includes(row.name)) return;
    for (const required of row.requires || []) visit(byName.get(required), [...seen, row.name]);
    out.add(row);
  };
  visit(byName.get(FRAMEWORK));
  for (const row of rows) visit(row);
  return [...out];
}

/** Its apps (installed or available), as its own App Manager lists them, and those its database is behind on. */
export async function tenantApps(name: string) {
  return await inTenant(name, async () => {
    const managed_by = tenant.readTenant(name)?.managedBy || null;
    const history = readAppHistory(name);
    if (!loopar.__wasInstalled__) return { installed: false, apps: [], outdated: [], managed_by, history };
    // Website templates only install in the template host: elsewhere they are not an option.
    const apps: Record<string, any>[] = (await AppManager.headers()).filter((a) => a.installed || !a.template_locked);
    for (const app of apps) app.pending_migrations = app.installed ? (await pendingMigrations(app.name)).length : 0;
    const outdated = inOrder(apps as any)
      .filter((a: any) => a.installed && !a.folder_mismatch && (isNewer(a.version, a.installed_version) || (a.version === a.installed_version && a.pending_migrations)))
      .map((a) => a.name);
    return { installed: true, apps, outdated, managed_by, history };
  });
}

export const tenantAppDependents = (name: string, app: string) => inTenant(name, () => installedDependents(app));

/** Start the job. What can be refused is refused here, before it starts. */
export async function startTenantAppsJob(name: string, action: AppAction, requested: string[], { cascade = false } = {}) {
  if (isRestoring(name)) conflict(`"${name}" is closed for maintenance (a restore, a migration or a cleanup). Try again when it finishes.`, 'MAINTENANCE');

  // A workspace run for a customer holds the customer's data: only its own
  // desk uninstalls there.
  const managedBy = tenant.readTenant(name)?.managedBy;
  if (action === 'uninstall' && managedBy) {
    loopar.throw({ status: 403, code: 'TENANT_MANAGED', title: 'Apps', message: `"${name}" is managed by ${managedBy.name} for its owner: its apps are uninstalled only from its own desk.` });
  }

  const apps = await inTenant(name, async () => {
    if (!loopar.__wasInstalled__) conflict(`"${name}" is not installed yet: open it to run its setup.`);
    const known = new Map((await AppManager.headers()).map((a) => [a.name, a]));
    for (const app of requested) {
      const row = known.get(app);
      if (!row || row.folder_mismatch) conflict(`"${app}" is not available on this server.`, 'APP_NOT_FOUND');
      if (action === 'install' && row.installed) conflict(`"${app}" is already installed in "${name}".`);
      if (action !== 'install' && !row.installed) conflict(`"${app}" is not installed in "${name}".`);
      if (action === 'uninstall' && app === FRAMEWORK) conflict('The framework itself is not uninstalled.');
      if (action !== 'uninstall') await assertAppLibraries(app);
    }
    if (action !== 'uninstall') return requested;
    const dependents = await installedDependents(requested[0]);
    if (dependents.length && !cascade) {
      conflict(`"${requested[0]}" can't be uninstalled: ${dependents.map((d) => `"${d}"`).join(', ')} ${dependents.length > 1 ? 'require' : 'requires'} it.`, 'APP_HAS_DEPENDENTS');
    }
    return [...dependents, requested[0]];
  });

  const verb = { install: 'Install', update: 'Update', uninstall: 'Uninstall' }[action];
  const title = `${verb} ${apps.length > 1 ? `${apps.length} apps` : apps[0]} in ${name}`;
  return startJob({
    kind: 'tenant-app',
    title,
    key: 'app-lifecycle', // one app operation at a time in that tenant, wherever it was started
    on: name,
    meta: { tenant: name, action, apps },
    run: () => inTenant(name, async () => {
      for (const [i, app] of apps.entries()) {
        if (apps.length > 1) jobSpan((i * 100) / apps.length, ((i + 1) * 100) / apps.length);
        if (action === 'uninstall') await (await loopar.getDocument('App', app)).unInstall();
        else await (await loadInstaller(app)).install(action === 'update');
      }
      jobStep(`${title}: finished`);
      return { tenant: name, action, apps };
    }),
  });
}
