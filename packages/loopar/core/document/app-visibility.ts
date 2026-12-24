'use strict';

/**
 * Which apps of this server a managed workspace is offered (tenant config
 * `managedBy`). Every app on the server is on the same disk; a workspace run
 * for a customer sees, of the ones it doesn't have:
 *
 *   1. what the server's owner decided for the app (config/app-visibility.json,
 *      App Manager of the control plane: "private" or "public");
 *   2. otherwise, what its repository is: public → offered; private → not.
 *
 * Whatever can't be told is private. An app the control plane installs there
 * is the workspace's from then on: it sees and updates it like any other.
 *
 * Git doesn't record whether a repository is public. The host is asked the
 * way an anonymous clone would, without credentials: only a public one answers.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { loopar } from '../loopar.ts';
import { tenant } from '../../bin/tenant/tenant-builder.ts';
import { getContext } from '../server/router/request-context.ts';

export type Visibility = 'public' | 'private';

const FRAMEWORK = 'loopar';
const TTL_MS = 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 5000;
const answers = new Map<string, { until: number; value: Promise<Visibility | null>; last: Visibility | null }>();

const choicesFile = () => path.join(process.cwd(), 'config', 'app-visibility.json');

/** What the owner decided, by app. */
export function visibilityChoices(): Record<string, Visibility> {
  try { return JSON.parse(fs.readFileSync(choicesFile(), 'utf8')) || {}; } catch { return {}; }
}

/** `null` goes back to what the repository says. */
export function chooseVisibility(app: string, value: Visibility | null) {
  const { [app]: _previous, ...rest } = visibilityChoices();
  const next = value ? { ...rest, [app]: value } : rest;
  if (!Object.keys(next).length) return fs.rmSync(choicesFile(), { force: true });
  fs.mkdirSync(path.dirname(choicesFile()), { recursive: true });
  fs.writeFileSync(`${choicesFile()}.tmp`, `${JSON.stringify(next, null, 2)}\n`);
  fs.renameSync(`${choicesFile()}.tmp`, choicesFile());
}

/** The https address of a git remote without its credentials, or null (a local path, another protocol). */
export function anonymousUrl(remote: string): string | null {
  const value = String(remote || '').trim();
  const ssh = /^(?:ssh:\/\/)?[\w.-]+@([\w.-]+)(?::\d+(?=\/))?[:/](.+)$/.exec(value);
  try {
    const url = new URL(ssh ? `https://${ssh[1]}/${ssh[2]}` : value);
    if (url.protocol !== 'https:') return null;
    return `https://${url.host}${url.pathname.replace(/\/+$/, '').replace(/\.git$/, '')}.git`;
  } catch { return null; }
}

/** Asks the host; null when it didn't say (offline, down). */
async function askHost(url: string): Promise<Visibility | null> {
  try {
    const res = await fetch(`${url}/info/refs?service=git-upload-pack`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    await res.body?.cancel();
    // A sign-in page also answers 200: only git's own answer counts.
    if (res.ok) return res.headers.get('content-type')?.includes('git-upload-pack') ? 'public' : 'private';
    return [401, 403, 404].includes(res.status) ? 'private' : null;
  } catch { return null; }
}

const remoteOf = (app: string) => new Promise<string>((resolve) => {
  const cwd = path.join(process.cwd(), 'apps', app);
  // Without its own .git, git would answer with the monorepo's remote.
  if (!fs.existsSync(path.join(cwd, '.git'))) return resolve('');
  execFile('git', ['remote', 'get-url', 'origin'], { cwd }, (error, stdout) => resolve(error ? '' : stdout.trim()));
});

/** Is the app's repository public? Remembered for an hour; the last answer stands while the host is down. */
export async function repoVisibility(app: string): Promise<Visibility> {
  const url = anonymousUrl(await remoteOf(app));
  if (!url) return 'private';
  let entry = answers.get(url);
  if (!entry || Date.now() > entry.until) {
    const fresh = { until: Date.now() + TTL_MS, value: askHost(url), last: entry?.last ?? null };
    entry = fresh;
    answers.set(url, fresh);
    fresh.value.then((value) => {
      if (value) fresh.last = value;
      else fresh.until = Date.now() + RETRY_MS;
    });
  }
  return (await entry.value) ?? entry.last ?? 'private';
}

export async function appVisibility(app: string): Promise<Visibility> {
  if (app === FRAMEWORK) return 'public';
  return visibilityChoices()[app] || await repoVisibility(app);
}

/** Does this workspace only see what it is offered? Not when the control plane acts in it. */
export const seesOnlyOffered = (name = loopar.tenantId) => !!tenant.readTenant(name)?.managedBy && !getContext()?.operator;

/** May this workspace see and install `app`? `header`: its installer.json's `App`. */
export async function isOffered(app: string, header: Record<string, any> | null = null) {
  if (!seesOnlyOffered() || app === FRAMEWORK) return true;
  if (header?.owner_tenant && header.owner_tenant === loopar.tenantId) return true;
  if (await loopar.appStatus(app) === 'installed') return true;
  return await appVisibility(app) === 'public';
}

/** Refuses an install the workspace wasn't offered, as if the app weren't here. */
export async function assertOffered(app: string, header: Record<string, any> | null = null) {
  if (await isOffered(app, header)) return;
  loopar.throw({ status: 404, code: 'APP_NOT_FOUND', title: 'Install', message: `"${app}" is not available for this workspace. Ask ${tenant.readTenant(loopar.tenantId)?.managedBy?.name} for it.` });
}
