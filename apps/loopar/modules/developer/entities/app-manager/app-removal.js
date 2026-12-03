'use strict';

/**
 * Removing an app from the server (the nucleus): its folder — code and its
 * own libraries — goes for every tenant. The opposite of Get App, and not an
 * uninstall: uninstalling only takes the app's data out of one tenant.
 *
 * Refused while anything still needs that folder: a tenant with the app
 * installed, another app on the server that requires it, or code that only
 * exists here (uncommitted, unpushed, or with no remote at all).
 */

import fs from 'fs';
import path from 'path';
import { loopar, tenant } from 'loopar';
import { getOrCreateTenantInstance } from 'loopar/core/loopar.js';
import { requestContext } from 'loopar/core/server/router/request-context.js';
import { jobStep, jobProgress } from 'loopar/core/jobs/jobs.js';
import { readAppHeader, parseRequires } from 'loopar/apps/core/modules/system/forms/installer/template.js';
import { statusApp } from './git-actions.js';

const FRAMEWORK = 'loopar';

const fail = (code, message) => loopar.throw({ status: 409, code, title: 'Remove from server', message });

/** The tenants that have `appName` installed, and those that couldn't be checked. */
async function tenantsWithApp(appName) {
  const names = tenant.tenantNames();
  const holding = [], unchecked = [];
  for (const [i, name] of names.entries()) {
    jobProgress(i, names.length, `Checking ${name}`);
    try {
      await getOrCreateTenantInstance(name);
      const status = await requestContext.run({ tenant: { name } }, () => loopar.appStatus(appName));
      if (status === 'installed') holding.push(name);
    } catch (e) {
      unchecked.push(name);
    }
  }
  return { holding, unchecked };
}

/** Other apps on the server whose header requires `appName`. */
function appsRequiring(appName) {
  const appsRoot = loopar.makePath(loopar.pathRoot, 'apps');
  return fs.readdirSync(appsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== appName)
    .map((d) => d.name)
    .filter((name) => parseRequires(readAppHeader(name)?.requires).includes(appName));
}

const hasClient = (dir, depth = 0) => {
  if (depth > 6) return false;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
  return entries.some((e) => e.isDirectory() && e.name !== 'node_modules' && !e.name.startsWith('.')
    && (e.name === 'client' || hasClient(path.join(dir, e.name), depth + 1)));
};

export async function removeAppFromServer(appName) {
  if (!appName || appName === FRAMEWORK) fail('CANT_REMOVE', 'The framework itself is not removed from here.');
  const dir = loopar.makePath(loopar.pathRoot, 'apps', appName);
  if (!fs.existsSync(dir) || !readAppHeader(appName)) fail('APP_NOT_FOUND', `"${appName}" is not on this server.`);

  // 1. Its code must exist somewhere else: removing is not a way to lose work.
  jobStep('Checking that the code is safe in its remote', 5);
  if (!fs.existsSync(path.join(dir, '.git'))) {
    fail('NOT_IN_GIT', `"${appName}" is not a git repository: its folder is the only copy. Publish it first.`);
  }
  const status = await statusApp(appName);
  if (status.files?.length) fail('UNCOMMITTED', `"${appName}" has ${status.files.length} uncommitted change(s): commit and push them, or discard them, first.`);
  if (!status.upstream) fail('NO_UPSTREAM', `"${appName}" has no remote branch: push it first, or it would be lost.`);
  if (status.ahead > 0) fail('UNPUSHED', `"${appName}" has ${status.ahead} unpushed commit(s): push them first.`);

  // 2. No other app on the server may need it.
  const requiring = appsRequiring(appName);
  if (requiring.length) {
    fail('REQUIRED_BY_APPS', `${requiring.map((a) => `"${a}"`).join(', ')} ${requiring.length > 1 ? 'require' : 'requires'} "${appName}": remove ${requiring.length > 1 ? 'them' : 'it'} first.`);
  }

  // 3. No tenant may have it installed.
  jobStep('Checking every site of this server', 15);
  const { holding, unchecked } = await tenantsWithApp(appName);
  if (holding.length) {
    fail('INSTALLED_IN_TENANTS', `"${appName}" is installed in ${holding.map((t) => `"${t}"`).join(', ')}: uninstall it there first.`);
  }
  if (unchecked.length) {
    fail('TENANTS_UNCHECKED', `Couldn't check ${unchecked.map((t) => `"${t}"`).join(', ')} (not loadable): fix or delete ${unchecked.length > 1 ? 'those sites' : 'that site'} first.`);
  }

  jobStep(`Removing apps/${appName}`, 90);
  const hadClient = hasClient(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  return { hadClient };
}
