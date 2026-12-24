'use strict';

/**
 * Shared build orchestrator: one build process at a time, behind a queue.
 * Jobs carry a `kind`: 'install' runs bun install, 'activate' deploys the
 * build/staging snapshot, anything else runs the full `build` script.
 * Imported by both the Tenant Manager and App Manager controllers, which
 * share this module's singleton state. Each queued job is also a background
 * job (core/jobs) that streams the process output to whoever started it.
 */

import { spawn } from 'child_process';
import { trackJob } from 'loopar/core/jobs/jobs';

const queue = [];
let current = null;
let child = null;
let history = [];
let emitFn = null;

export function setEmitter(fn) {
  if (typeof fn === 'function') emitFn = fn;
}

/** A queue entry without its job handle (state only: what the Tenant Manager shows). */
const plain = ({ tracked, onSuccess, ...rest }) => rest;

export function snapshot() {
  return {
    build: current ? plain(current) : { state: 'idle' },
    queue: queue.map((j) => ({ id: j.id, scope: j.scope })),
  };
}

export function getBuildStatus() {
  return { ...snapshot(), history };
}

function emit() {
  if (emitFn) emitFn('buildStatus', snapshot());
}

function runNext() {
  if (current || queue.length === 0) return;

  const job = queue.shift();
  current = { ...job, state: 'running', startedAt: Date.now() };
  emit();
  const tracked = job.tracked;
  tracked?.start();

  const isInstall = job.kind === 'install';
  const isActivate = job.kind === 'activate';

  // install → bun install; activate → deploy build/staging snapshot; else → full build.
  // Always the runtime running the core (process.execPath): Bun is the installer too.
  const cmd = process.execPath;
  let args, tag;
  if (isInstall) {
    args = ['install', ...(job.immutable === false ? [] : ['--frozen-lockfile'])];
    tag = job.scope === 'install' ? 'install' : job.scope;
  } else if (isActivate) {
    args = ['bin/build/activate-staging.ts'];
    tag = 'activate';
  } else {
    args = ['run', 'build'];
    tag = 'build';
  }

  child = spawn(cmd, args, {
    cwd: job.cwd,
    env: {
      ...process.env,
      // Don't force NODE_ENV=production for install (it must keep devDependencies).
      ...(isInstall ? {} : { NODE_ENV: 'production' }),
      BUILD_INITIATOR: job.initiator || undefined,
      LOOPAR_FORCE_BUILD: job.force ? '1' : undefined,
      FORCE_COLOR: '0',
      TENANT_ID: undefined,
      TENANT_PATH: undefined,
      PORT: undefined,
      DOMAIN: undefined,
      HMR_PORT: undefined,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // Process output, line by line, to the job's log.
  const toLog = (level) => {
    let rest = '';
    return (chunk) => {
      const text = rest + chunk.toString();
      const lines = text.split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) tracked?.log(line, level);
    };
  };
  const logOut = toLog('info');
  const logErr = toLog('warn');

  child.stdout.on('data', (c) => { process.stdout.write(`[${tag}] ${c}`); logOut(c); });
  child.stderr.on('data', (c) => { process.stderr.write(`[${tag}] ${c}`); logErr(c); });

  const finish = (patch) => {
    if (patch.state === 'completed') {
      tracked?.finish({ exitCode: patch.exitCode ?? 0 });
      // What follows a successful job (e.g. a build after an app's libraries).
      try { job.onSuccess?.(); } catch (e) { console.error(`[${tag}] after-success step failed:`, e); }
    }
    else tracked?.fail(patch.error || `${tag} exited with code ${patch.exitCode}`);
    current = { ...current, ...patch, finishedAt: Date.now() };
    delete current.tracked;
    delete current.onSuccess;
    history.unshift(current);
    history = history.slice(0, 10);
    emit();            // emit the terminal state (completed/failed) so listeners react
    current = null;
    child = null;
    runNext();         // starts the next job (emits running) or leaves idle
  };

  child.on('exit', (code) =>
    finish({ state: code === 0 ? 'completed' : 'failed', exitCode: code })
  );
  child.on('error', (err) => finish({ state: 'failed', error: err.message }));
}

export function enqueueBuild({ scope = 'all', cwd, initiator, force = false }: Record<string, any> = {}): Record<string, any> {
  const fullPending =
    (current && current.scope === 'all') || queue.some((j) => j.scope === 'all');

  if (scope === 'all') {
    // A full build covers the queued builds; installs and activations stay.
    for (let i = queue.length - 1; i >= 0; i--) {
      if (!['install', 'activate'].includes(queue[i].kind)) queue.splice(i, 1);
    }
    if (current && current.scope === 'all') {
      return { queued: false, reason: 'ALREADY_RUNNING', ...snapshot() };
    }
  } else {
    if (fullPending) {
      return { queued: false, reason: 'COVERED_BY_FULL', ...snapshot() };
    }
    const dup =
      (current && current.scope === scope) ||
      queue.some((j) => j.scope === scope);
    if (dup) {
      return { queued: false, reason: 'ALREADY_QUEUED', ...snapshot() };
    }
  }

  const tracked = trackJob({ kind: 'build', title: scope === 'all' ? 'Build' : `Build ${scope}`, meta: { scope } });
  const job = { id: tracked.id, scope, cwd, initiator, force, tracked };
  queue.push(job);
  emit();
  runNext();
  return { queued: true, jobId: job.id, job: tracked.job, ...snapshot() };
}

/**
 * bun install. By default the framework's (root) install; with a `scope`
 * (and its `cwd`) another package — an app's own libraries
 * (apps/<app>) — deduplicated per scope. `immutable: false` lets Bun write
 * the lockfile (development); `onSuccess` runs once the install completed.
 */
export function enqueueInstall({ cwd, initiator, scope = 'install', title = 'Install dependencies', immutable = true, onSuccess = null }: Record<string, any> = {}): Record<string, any> {
  const installPending =
    (current && current.kind === 'install' && current.scope === scope) ||
    queue.some((j) => j.kind === 'install' && j.scope === scope);
  if (installPending) {
    return { queued: false, reason: 'ALREADY_QUEUED', ...snapshot() };
  }
  const tracked = trackJob({ kind: 'build', title });
  const job = { id: tracked.id, kind: 'install', scope, cwd, initiator, immutable, onSuccess, tracked };
  queue.push(job);
  emit();
  runNext();
  return { queued: true, jobId: job.id, job: tracked.job, ...snapshot() };
}

export function enqueueActivate({ cwd, initiator }: Record<string, any> = {}): Record<string, any> {
  const pending =
    (current && current.kind === 'activate') ||
    queue.some((j) => j.kind === 'activate');
  if (pending) {
    return { queued: false, reason: 'ALREADY_QUEUED', ...snapshot() };
  }
  const tracked = trackJob({ kind: 'build', title: 'Activate build' });
  const job = { id: tracked.id, kind: 'activate', scope: 'activate', cwd, initiator, tracked };
  queue.push(job);
  emit();
  runNext();
  return { queued: true, jobId: job.id, job: tracked.job, ...snapshot() };
}
