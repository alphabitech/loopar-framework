'use strict';

import { $ } from 'bun';
import fs from 'fs';
import { loopar } from 'loopar';
import { resolveGitAccount, loadGitAccount, getAskpassScript, resolveServerAccount } from './git-accounts.ts';
import { getRepository, createRepository } from './github-api.ts';
import { tagName, versionAt } from 'loopar/apps/core/modules/system/forms/installer/app-source';

/**
 * Run git through Bun's shell. Each element of `args` reaches git as one
 * argument (interpolated arrays are escaped, never re-parsed by a shell).
 * Throws a ShellError — with `stderr` — on a non-zero exit.
 */
async function runGit(args: string[], { cwd, env }: { cwd?: string; env?: Record<string, string | undefined> } = {}) {
  const r = await $`git ${args}`.cwd(cwd ?? process.cwd()).env(env ?? process.env).quiet();
  return { stdout: r.stdout.toString(), stderr: r.stderr.toString() };
}

/**
 * Failures are thrown as typed errors (status + code + title) and rendered by
 * the error middleware. Negative-but-valid outcomes (nothing to push/commit)
 * are returned with `noop: true` — they are not request failures.
 */
function fail(status, code, message, title = 'Git error') {
  loopar.throw({ status, code, title, message });
}

const stderrOf = (e, fallback) => (e?.stderr || e?.message || fallback).toString().trim();

export function getCwdForApp(name) {
  const appPath = loopar.makePath(loopar.pathRoot, 'apps', name);
  const ownGitPath = loopar.makePath(appPath, '.git');
  const hasOwnGit = fs.existsSync(ownGitPath);

  if (name === 'loopar' && !hasOwnGit) {
    return { cwd: loopar.pathRoot, isFramework: true };
  }

  if (!hasOwnGit) {
    fail(404, 'NO_GIT_DIR',
      `App '${name}' has no git repository at ${appPath}. ` +
      `Use 'Get App' to clone it from a remote first.`);
  }

  return { cwd: appPath, isFramework: false };
}

export function getAppVersion(name) {
  try {
    const installerPath = loopar.makePath(loopar.pathRoot, 'apps', name, 'installer.json');
    if (!fs.existsSync(installerPath)) return null;
    const data = JSON.parse(fs.readFileSync(installerPath, 'utf8'));
    return (data && data.App && data.App.version) || null;
  } catch {
    return null;
  }
}

const AUTH_FAILURE = /\b403\b|permission to .* denied|authentication failed|could not read (username|password)|repository not found/i;

/**
 * Run git. With `account`, the command authenticates with that account's
 * token (via GIT_ASKPASS; machine credential helpers are disabled so the
 * keychain can't win) and commits are authored as that account.
 */
async function git(cwd, args, account = null) {
  // A server has no terminal: git must fail instead of waiting for a password.
  const opts: Record<string, any> = { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } };
  let fullArgs = args;

  if (account) {
    fullArgs = [
      '-c', 'credential.helper=',
      ...(account.author?.name ? ['-c', `user.name=${account.author.name}`] : []),
      ...(account.author?.email ? ['-c', `user.email=${account.author.email}`] : []),
      ...args,
    ];
    opts.env = {
      ...process.env,
      GIT_ASKPASS: getAskpassScript(),
      GIT_TERMINAL_PROMPT: '0',
      LOOPAR_GIT_USERNAME: account.username,
      LOOPAR_GIT_TOKEN: account.token,
    };
  }

  try {
    const { stdout, stderr } = await runGit(fullArgs, opts);
    return { stdout: (stdout || '').trim(), stderr: (stderr || '').trim() };
  } catch (e) {
    const detail = stderrOf(e, `git ${args[0]} failed`);
    if (account && AUTH_FAILURE.test(detail)) {
      fail(403, 'GIT_ACCESS_DENIED',
        `The git account ${account.name} has no access to this repository (or its token expired).\n\n${detail}`);
    }
    fail(500, 'GIT_ERROR', detail);
  }
}

/** The acting user's account for the app's origin remote (null when none). */
async function accountFor(cwd) {
  let url = '';
  try {
    url = (await runGit(['remote', 'get-url', 'origin'], { cwd })).stdout.trim();
  } catch {
    return null;
  }
  return await resolveGitAccount(url);
}

/** The account this server has for an app's repository, whoever added it (the terminal's builder has no user). */
export async function serverAccount(name) {
  const url = await getRemoteUrl(name);
  return url ? await resolveServerAccount(url) : null;
}

/** A working tree pinned to a version (detached HEAD) has no branch to commit to or pull into. */
async function pinnedAt(cwd) {
  try {
    await runGit(['symbolic-ref', '-q', 'HEAD'], { cwd });
    return null;
  } catch {
    try {
      const { stdout } = await runGit(['describe', '--tags', '--exact-match', 'HEAD'], { cwd });
      return stdout.trim() || 'a fixed commit';
    } catch {
      return 'a fixed commit';
    }
  }
}

async function failIfPinned(cwd, name, verb) {
  const at = await pinnedAt(cwd);
  if (at) {
    fail(409, 'PINNED',
      `apps/${name} is pinned to ${at}. Return it to the latest version (Versions → Latest) before you ${verb}.`,
      'Versions');
  }
}

async function hasOrigin(cwd) {
  try {
    await runGit(['remote', 'get-url', 'origin'], { cwd });
    return true;
  } catch {
    return false;
  }
}

async function tagExists(cwd, tag) {
  try {
    await runGit(['rev-parse', '-q', '--verify', `refs/tags/${tag}`], { cwd });
    return true;
  } catch {
    return false;
  }
}

/**
 * A commit that ships a new installer version is that version: it gets the
 * annotated tag `<app>@<version>` (pushed with the commits). A commit at an
 * already tagged version is just history. Returns the new tag, or null.
 */
async function tagVersion(name, cwd, account) {
  const version = await versionAt(name, 'HEAD');
  if (!version) return null;
  const tag = tagName(name, version);
  if (await tagExists(cwd, tag)) return null;
  await git(cwd, ['tag', '-a', tag, '-m', `${name} ${version}`], account);
  return tag;
}

/** The branch a pinned app returns to: origin's default, else main/master. */
async function defaultBranch(cwd) {
  try {
    const { stdout } = await runGit(['symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD'], { cwd });
    const ref = stdout.trim();
    if (ref) return ref.replace(/^origin\//, '');
  } catch {}
  for (const branch of ['main', 'master']) {
    try {
      await runGit(['rev-parse', '-q', '--verify', `refs/heads/${branch}`], { cwd });
      return branch;
    } catch {}
  }
  fail(409, 'NO_BRANCH', 'Could not tell which branch holds the latest version (no origin/HEAD, main or master).', 'Versions');
}

async function changedFiles(cwd, before, after) {
  if (before === after) return 0;
  try {
    const { stdout } = await git(cwd, ['diff', '--name-only', `${before}..${after}`]);
    return stdout ? stdout.split('\n').filter(Boolean).length : 0;
  } catch {
    return 0;
  }
}

/**
 * Clone `repoUrl` into `cwd/dest` with the acting user's Git Account for that
 * repository (same resolution as push/publish). Without an account git can
 * only reach public repos: a server has no keychain and no terminal to ask.
 */
export async function cloneRepo(repoUrl, dest, cwd) {
  const account = await resolveGitAccount(repoUrl);
  if (account) return await git(cwd, ['clone', repoUrl, dest], account);

  try {
    // No prompt fallback: fail fast instead of hanging on a username prompt.
    return await runGit(['clone', repoUrl, dest], {
      cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
  } catch (e) {
    const detail = stderrOf(e, 'git clone failed');
    if (AUTH_FAILURE.test(detail)) {
      fail(403, 'GIT_ACCOUNT_REQUIRED',
        `${repoUrl} is private or doesn't exist. Add a Git Account (Developer → Git Account) with a token that can read it, then try again.\n\n${detail}`,
        'Get App');
    }
    fail(500, 'GIT_ERROR', detail);
  }
}

export async function getStatus(cwd) {
  const { stdout: porcelain } = await git(cwd, ['status', '--porcelain']);
  const files = porcelain ? porcelain.split('\n').filter(Boolean).slice(0, 20) : [];
  const clean = files.length === 0;

  let branch = 'HEAD';
  try {
    branch = (await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])).stdout || 'HEAD';
  } catch {}

  let ahead = 0, behind = 0, upstream = true;
  try {
    const { stdout } = await git(cwd, ['rev-list', '--left-right', '--count', '@{u}...HEAD']);
    const [b, a] = stdout.split(/\s+/).map(n => parseInt(n, 10) || 0);
    behind = b;
    ahead = a;
  } catch {
    // No upstream tracking (never pushed, or pushed without -u).
    upstream = false;
  }

  return { clean, files, ahead, behind, branch, upstream };
}

export async function pullApp(name) {
  const { cwd, isFramework } = getCwdForApp(name);
  const before = (await git(cwd, ['rev-parse', 'HEAD'])).stdout;

  const status = await getStatus(cwd);
  if (!status.clean) {
    fail(409, 'DIRTY',
      `Uncommitted changes detected${isFramework ? ' in monorepo' : ` in apps/${name}`} ` +
      `(${status.files.length} file${status.files.length === 1 ? '' : 's'}). ` +
      `Commit/push them, or 'git reset --hard' to discard.`);
  }

  await failIfPinned(cwd, name, 'pull');

  // With the tags: they are the app's versions (Versions lists them).
  const pullOut = await git(cwd, ['pull', '--ff-only', '--tags'], await accountFor(cwd));

  const after = (await git(cwd, ['rev-parse', 'HEAD'])).stdout;
  const changed = before !== after;
  const filesChanged = await changedFiles(cwd, before, after);

  return {
    is_framework: isFramework,
    before_sha: before,
    after_sha: after,
    files_changed: filesChanged,
    // The core caches server modules for its whole life (preloaded at boot),
    // so any pulled change — framework or app — needs a core reload.
    needs_restart: changed,
    message: pullOut.stdout || pullOut.stderr || (changed ? 'Pulled.' : 'Already up to date.'),
  };
}

/** `dirty`: push the commits although other files are still uncommitted. */
export async function pushApp(name, { account = null, dirty = false }: { account?: Awaited<ReturnType<typeof loadGitAccount>> | null; dirty?: boolean } = {}) {
  const { cwd, isFramework } = getCwdForApp(name);
  const status = await getStatus(cwd);

  if (!status.clean && !dirty) {
    fail(409, 'DIRTY',
      `Uncommitted changes${isFramework ? ' in monorepo' : ` in apps/${name}`}: ` +
      `commit them before pushing.`);
  }
  if (status.behind > 0) {
    fail(409, 'BEHIND', `Local is behind remote by ${status.behind} commit(s). Pull first.`);
  }
  if (status.upstream && status.ahead === 0) {
    return { noop: true, message: 'Nothing to push. Local is in sync with remote.' };
  }

  // No upstream yet (first push, or a publish whose push failed): set it.
  // --follow-tags: the version tags of the pushed commits go with them.
  const pushOut = await git(cwd, status.upstream ? ['push', '--follow-tags'] : ['push', '--follow-tags', '-u', 'origin', status.branch], account ?? await accountFor(cwd));

  return {
    is_framework: isFramework,
    pushed: status.ahead,
    message: pushOut.stdout || pushOut.stderr || `Pushed ${status.ahead} commit(s).`,
  };
}

export async function commitApp(name, message) {
  if (!message || !message.trim()) {
    fail(400, 'NO_MESSAGE', 'Commit message is required.', 'Commit');
  }

  const { cwd, isFramework } = getCwdForApp(name);
  const status = await getStatus(cwd);

  if (status.clean) {
    return {
      noop: true,
      message: `Nothing to commit${isFramework ? ' in monorepo' : ` in apps/${name}`}. Working tree is already clean.`,
    };
  }

  await failIfPinned(cwd, name, 'commit');

  const account = await accountFor(cwd);
  await git(cwd, ['add', '.']);
  const commitOut = await git(cwd, ['commit', '-m', message.trim()], account);

  const sha = (await git(cwd, ['rev-parse', 'HEAD'])).stdout;
  const tag = await tagVersion(name, cwd, account);

  return {
    is_framework: isFramework,
    sha,
    tag,
    files_committed: status.files.length,
    message: commitOut.stdout || `Committed ${status.files.length} file(s).`,
  };
}

export async function discardApp(name) {
  const { cwd, isFramework } = getCwdForApp(name);

  await git(cwd, ['reset', '--hard', 'HEAD']);
  await git(cwd, ['clean', '-fd']);

  return {
    is_framework: isFramework,
    message: `Discarded local changes${isFramework ? ' in monorepo' : ` in apps/${name}`}.`,
  };
}

export async function getRemoteUrl(name) {
  let cwd, isFramework;
  try {
    ({ cwd, isFramework } = getCwdForApp(name));
  } catch {
    return '';
  }
  try {
    const { stdout } = await git(cwd, ['remote', 'get-url', 'origin']);
    return stdout || '';
  } catch {
    return '';
  }
}

/**
 * Connect an app to a remote and push it.
 *  - With `account` (one of the acting user's Git Accounts): the repository
 *    is `owner/repo` on GitHub (owner defaults to the account's user) and is
 *    created through the API when it doesn't exist yet.
 *  - With `remoteUrl` instead: any host, using the machine's credentials.
 */
export async function publishApp(name, { account, owner, repo, isPrivate = true, remoteUrl, message = 'Initial commit' }: Record<string, any> = {}) {
  if (name === 'loopar') {
    fail(409, 'IS_FRAMEWORK', 'Framework is published with the monorepo, not from App Manager.', 'Publish');
  }

  const appPath = loopar.makePath(loopar.pathRoot, 'apps', name);
  if (!fs.existsSync(appPath)) {
    fail(404, 'NO_DIR', `App directory ${appPath} does not exist.`, 'Publish');
  }

  let acc = null;
  let url;
  let created = false;
  if (account) {
    acc = await loadGitAccount(account);
    owner = String(owner || acc.username).trim();
    repo = String(repo || '').trim().replace(/\.git$/i, '');
    if (!/^[A-Za-z0-9._-]+$/.test(repo)) {
      fail(400, 'INVALID_REPO', 'Repository name may only contain letters, digits, ".", "-" and "_".', 'Publish');
    }
    const existing = await getRepository(acc.token, owner, repo);
    if (!existing) {
      await createRepository(acc.token, { owner, repo, isPrivate, username: acc.username });
      created = true;
    }
    url = `https://github.com/${owner}/${repo}.git`;
  } else if (remoteUrl && remoteUrl.trim()) {
    url = remoteUrl.trim();
  } else {
    fail(400, 'NO_REMOTE', 'Choose a git account and repository (or give a remote URL).', 'Publish');
  }

  const msg = (message || 'Initial commit').trim();
  const hasGit = fs.existsSync(loopar.makePath(appPath, '.git'));

  let hasOrigin = false;
  if (hasGit) {
    try {
      await git(appPath, ['remote', 'get-url', 'origin']);
      hasOrigin = true;
    } catch {
      hasOrigin = false;
    }
  }

  if (hasGit && hasOrigin) {
    fail(409, 'ALREADY_CONNECTED', `'${name}' already has a remote configured. Use Push to send changes.`, 'Publish');
  }

  try {
    if (!hasGit) {
      await git(appPath, ['init']);
      await git(appPath, ['remote', 'add', 'origin', url]);
      await git(appPath, ['add', '.']);
      await git(appPath, ['commit', '-m', msg], acc);
    } else {
      await git(appPath, ['remote', 'add', 'origin', url]);

      let hasHead = true;
      try {
        await git(appPath, ['rev-parse', 'HEAD']);
      } catch {
        hasHead = false;
      }
      if (!hasHead) {
        try {
          await git(appPath, ['add', '.']);
          await git(appPath, ['commit', '-m', msg], acc);
        } catch {
          fail(409, 'EMPTY_REPO', `'${name}' has .git but no commits and nothing stageable. Add content before publishing.`, 'Publish');
        }
      }
    }

    let branch = 'main';
    try {
      branch = (await git(appPath, ['symbolic-ref', '--short', 'HEAD'])).stdout || 'main';
    } catch {}

    await tagVersion(name, appPath, acc);
    await git(appPath, ['push', '--follow-tags', '-u', 'origin', branch], acc);

    return {
      remote_url: url,
      branch,
      created,
      message: `${created ? `Created ${url}. ` : ''}` + (hasGit
        ? `Connected '${name}' to ${url} and pushed ${branch}.`
        : `Published '${name}' to ${url} on branch ${branch}.`),
    };
  } catch (e) {
    // Roll back the connection so a failed publish (auth, missing repo…)
    // doesn't leave the app looking connected. Local commits are kept; the
    // next Publish just re-adds origin and pushes.
    await runGit(['remote', 'remove', 'origin'], { cwd: appPath }).catch(() => {});
    fail(Number(e.status) || 500, e.code || 'GIT_ERROR',
      `${stderrOf(e, 'Publish failed')}\n\nThe remote was not connected; fix the issue and Publish again.`,
      e.title || 'Publish');
  }
}

export async function getDiff(name) {
  const { cwd, isFramework } = getCwdForApp(name);

  const stats = {};
  try {
    const { stdout } = await git(cwd, ['diff', '--numstat', 'HEAD']);
    if (stdout) {
      for (const line of stdout.split('\n').filter(Boolean)) {
        const parts = line.split('\t');
        if (parts.length >= 3) {
          stats[parts[2]] = {
            insertions: parseInt(parts[0], 10) || 0,
            deletions: parseInt(parts[1], 10) || 0,
          };
        }
      }
    }
  } catch {}

  const files = [];
  const { stdout: porcelain } = await git(cwd, ['status', '--porcelain']);
  if (porcelain) {
    for (const line of porcelain.split('\n').filter(Boolean)) {
      const flag = line.substring(0, 2).trim() || '?';
      const path = line.substring(3).trim();
      const s = stats[path] || { insertions: 0, deletions: 0 };
      files.push({
        status: flag,
        path,
        insertions: s.insertions,
        deletions: s.deletions,
      });
    }
  }

  let branch = 'HEAD';
  try {
    branch = (await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])).stdout || 'HEAD';
  } catch {}

  let recent_commits = [];
  try {
    const { stdout } = await git(cwd, ['log', '--oneline', '-n', '5']);
    if (stdout) {
      recent_commits = stdout.split('\n').filter(Boolean).map(line => {
        const idx = line.indexOf(' ');
        return idx > 0
          ? { sha: line.substring(0, idx), subject: line.substring(idx + 1) }
          : { sha: line, subject: '' };
      });
    }
  } catch {}

  const version = getAppVersion(name);

  return {
    is_framework: isFramework,
    branch,
    clean: files.length === 0,
    files,
    recent_commits,
    version,
    suggested_message: version ? `Update to version ${version}` : null,
  };
}

/**
 * Status plus what the remote brings: when the branch is behind its upstream,
 * the version in the upstream's installer.json (as of the last fetch).
 */
export async function statusApp(name) {
  const { cwd, isFramework } = getCwdForApp(name);
  const status: Record<string, any> = await getStatus(cwd);
  status.remote_version = status.upstream && status.behind > 0 ? await versionAt(name, '@{u}') : null;
  status.fetched_at = lastFetch.get(name) || null;
  return { ...status, is_framework: isFramework };
}

/** When each app's origin was last fetched (ms): a fetch per app at most every FETCH_TTL. */
const lastFetch = new Map<string, number>();
const FETCH_TTL = 5 * 60 * 1000;
const FETCH_TIMEOUT = 20 * 1000;

/**
 * Fetch origin (branches and tags), so ahead/behind and the remote version
 * say what the remote has now. Skipped when fetched within FETCH_TTL unless
 * `force`. Returns true when it fetched; a failure (offline, no access) is
 * the caller's to report, the local state is left as it was.
 */
export async function fetchApp(name, { force = false } = {}) {
  const { cwd } = getCwdForApp(name);
  if (!(await hasOrigin(cwd))) return false;
  const last = lastFetch.get(name) || 0;
  if (!force && Date.now() - last < FETCH_TTL) return false;

  const account = (await accountFor(cwd)) ?? (await serverAccount(name).catch(() => null));
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Fetching ${name} took longer than ${FETCH_TIMEOUT / 1000}s`)), FETCH_TIMEOUT);
  });
  try {
    await Promise.race([git(cwd, ['fetch', '--quiet', '--tags', 'origin'], account), timeout]);
  } finally {
    clearTimeout(timer);
  }
  lastFetch.set(name, Date.now());
  return true;
}

/**
 * Move an app's code to one of its versions (a `<app>@<version>` tag, the
 * working tree pinned there) or back to the latest one (`latest`: its branch,
 * pulled). Like a pull, it changes the code of every tenant on this server:
 * each tenant then aligns its database with the app's Update / Rollback.
 */
export async function switchVersion(name, target) {
  const { cwd, isFramework } = getCwdForApp(name);
  if (isFramework) {
    fail(409, 'IS_FRAMEWORK',
      'The framework moves with the whole monorepo and the running core: its versions are not switched from here.',
      'Versions');
  }

  const status = await getStatus(cwd);
  if (!status.clean) {
    fail(409, 'DIRTY',
      `Uncommitted changes in apps/${name} (${status.files.length} file${status.files.length === 1 ? '' : 's'}): ` +
      `commit or discard them before changing its version.`, 'Versions');
  }

  const account = await accountFor(cwd);
  const remote = await hasOrigin(cwd);
  const before = (await git(cwd, ['rev-parse', 'HEAD'])).stdout;
  let label;

  if (target === 'latest') {
    const branch = await defaultBranch(cwd);
    await git(cwd, ['checkout', branch]);
    if (remote) await git(cwd, ['pull', '--ff-only', '--tags'], account);
    label = `the latest version (${branch})`;
  } else {
    const tag = String(target || '').trim();
    if (!tag.startsWith(`${name}@`)) fail(400, 'BAD_VERSION', `"${tag}" is not a version of ${name}.`, 'Versions');
    if (!(await tagExists(cwd, tag)) && remote) await git(cwd, ['fetch', '--tags'], account);
    if (!(await tagExists(cwd, tag))) fail(404, 'NO_VERSION', `Version ${tag} doesn't exist.`, 'Versions');
    await git(cwd, ['-c', 'advice.detachedHead=false', 'checkout', '--detach', `refs/tags/${tag}`]);
    label = tag;
  }

  const after = (await git(cwd, ['rev-parse', 'HEAD'])).stdout;
  const filesChanged = await changedFiles(cwd, before, after);

  return {
    before_sha: before,
    after_sha: after,
    files_changed: filesChanged,
    needs_restart: before !== after,
    version: getAppVersion(name),
    pinned: target !== 'latest',
    message: before === after ? `apps/${name} is already at ${label}.` : `apps/${name} is now at ${label}.`,
  };
}
