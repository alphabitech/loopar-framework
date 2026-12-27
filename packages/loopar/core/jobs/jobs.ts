'use strict';

/**
 * Background jobs: long operations (installing or updating an app, a build)
 * run after the request has answered, and report their progress over
 * realtime instead of holding an HTTP request open.
 *
 *   const job = startJob({ kind: 'install', title: 'Install erp', key: 'install', run: async () => { ... } });
 *   // → answer the request with { job }: the client follows it.
 *
 * Inside `run` — and anything it calls, however deep (installer, nested
 * requirement installs) — jobStep / jobLog / jobProgress report to the
 * current job through an AsyncLocalStorage.
 *
 * Overall progress (`percent`, 0-100) never goes back. A step may set it
 * (`jobStep(msg, 40)`); `jobRange(40, 80)` maps the next jobProgress(done,
 * total) into that stretch, so a loop of documents fills only its phase and
 * the bar doesn't read 100% while later phases still run. Outside a job they do nothing,
 * so shared code (the setup wizard's install) reports nowhere and is unchanged.
 *
 * Events go to `user:<user>` of the job's tenant (action `job`): only the
 * user who started it, only in that tenant. State lives in memory: the core
 * runs one instance; a job lost to a restart reads as not found.
 * `key` is a lock per tenant: while a job with the same key runs, starting
 * another returns the running one (`alreadyRunning`).
 */

import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { RealtimeManager } from '../realtime/RealtimeManager.ts';
import { broadcast, clustered, coreIndex, onCluster } from '../cluster/cluster.ts';
import { progressCount, progressDone, progressNotice, progressStep } from './console-progress.ts';
import { loopar } from '../loopar.ts';
import { debugCollector } from '../debug/collector.ts';

export type JobState = 'queued' | 'running' | 'completed' | 'failed';

export interface JobLogLine { t: number; level: string; message: string }

export interface JobProgress { done: number; total: number; label?: string }

/** A job record, as kept in memory. */
export interface Job {
  id: string;
  kind: string;
  title: string;
  key: string | null;
  tenant: string | null;
  /** The tenant it works on, when it isn't its own (the control plane updating another site). */
  on?: string | null;
  user: string | null;
  meta: Record<string, any> | null;
  state: JobState;
  step: string | null;
  progress: JobProgress | null;
  percent: number | null;
  range: [number, number] | null;
  span?: [number, number];
  result: unknown;
  error: string | null;
  errorLink?: { label: string; to: string };
  log: JobLogLine[];
  sentLines: number;
  /** Lines ever added (the log keeps the last MAX_LOG), and how many the other cores have. */
  linesAdded?: number;
  mirroredLines?: number;
  /** A job running in another core (config/core.json `instances`): a copy, no controls. */
  remote?: boolean;
  startedAt: number | null;
  finishedAt: number | null;
  lastEmit?: number;
  emitTimer?: ReturnType<typeof setTimeout> | null;
  onceResults?: Map<string, unknown>;
  /** It can be stopped now (JobControls.stoppable), and what it is writing (JobControls.live). */
  stoppable?: boolean;
  live?: string | null;
  abort?: AbortController;
}

/** What starts a job: `key` is a lock per tenant (one running job per key). */
export interface JobSpec {
  kind: string;
  title?: string;
  key?: string | null;
  meta?: Record<string, any> | null;
  /**
   * Another tenant the job works on: `key` locks that one, against its own
   * jobs too. The job stays its starter's: only they follow it.
   */
  on?: string | null;
}

/** The controls a running job reports through (startJob's `run(ctl)`, trackJob). */
export interface JobControls {
  id: string;
  start(): void;
  step(message: unknown, percent?: number | null): void;
  span(from: number, to: number): void;
  once<T>(key: string, fn: () => T | Promise<T>): Promise<T>;
  range(from: number, to: number): void;
  log(message: unknown, level?: string): void;
  progress(done: number, total: number, label?: string | null): void;
  /** Aborted when somebody stops the job (stopJob): the work listens to it, nothing is killed. */
  signal: AbortSignal;
  /** Whether it may be stopped from here on. It may not unless it says so. */
  stoppable(value: boolean): void;
  /** What it is writing right now, whole each time; the next step or the end clears it. */
  live(text: string | null): void;
  finish(result?: unknown): void;
  fail(error: unknown): void;
}

const MAX_LOG = 2000;
const KEEP_FINISHED = 20;
const EMIT_EVERY_MS = 150;
const ACTION = 'job';

const jobs = new Map<string, Job>();
const jobContext = new AsyncLocalStorage<JobControls>();
// The exclusive (keyed) job running in each tenant: where reports land if
// some library along the way drops the async context.
const activeByTenant = new Map<string | null, JobControls>();

const now = () => Date.now();

/** What the client sees of a job. */
export function publicJob(job: Job | null, { withLog = true } = {}) {
  if (!job) return null;
  const { id, kind, title, tenant, on, user, key, state, step, progress, percent, result, error, errorLink, startedAt, finishedAt, meta, stoppable = false, live = null } = job;
  return {
    id, kind, title, tenant, on, user, key, state, step, progress, percent, result, error, errorLink, startedAt, finishedAt, meta, stoppable, live,
    ...(withLog ? { log: job.log } : { logSize: job.log.length }),
  };
}

// ── several cores: each keeps a copy of the others' jobs ──────────
// The page that follows a job asks any core (the kernel picks it), and a key
// running in one core must not start again in another.

const remoteJobs = new Map<string, Job>();

function mirror(job: Job) {
  if (!clustered() || job.remote) return;
  const added = job.linesAdded || 0;
  const fresh = Math.min(job.log.length, added - (job.mirroredLines || 0));
  job.mirroredLines = added;
  broadcast('jobs:mirror', { job: { ...publicJob(job, { withLog: false }), range: job.range, core: coreIndex() }, lines: fresh > 0 ? job.log.slice(-fresh) : [] });
}

onCluster('jobs:mirror', ({ job: snapshot, lines }: { job: any; lines: JobLogLine[] }) => {
  const { logSize: _size, ...fields } = snapshot;
  const copy = remoteJobs.get(fields.id) ?? ({ log: [], sentLines: 0 } as unknown as Job);
  Object.assign(copy, fields, { remote: true });
  copy.log.push(...lines);
  if (copy.log.length > MAX_LOG) copy.log.splice(0, copy.log.length - MAX_LOG);
  remoteJobs.set(copy.id, copy);
  // Keep the copies of finished jobs as the owner keeps its own (KEEP_FINISHED).
  const finished = [...remoteJobs.values()]
    .filter((j) => !['queued', 'running'].includes(j.state))
    .sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));
  for (const j of finished.slice(KEEP_FINISHED)) remoteJobs.delete(j.id);
});

// A core that exits takes its running jobs with it.
onCluster('cluster:core-exit', (index: number) => {
  for (const job of remoteJobs.values()) {
    if ((job as Job & { core?: number }).core === index && ['queued', 'running'].includes(job.state)) {
      Object.assign(job, { state: 'failed', error: 'The server process running this job stopped.', finishedAt: now() });
    }
  }
});

function emitNow(job: Job, { trace = false } = {}) {
  job.lastEmit = now();
  job.emitTimer && clearTimeout(job.emitTimer);
  job.emitTimer = null;
  mirror(job);
  if (!job.tenant || !job.user) return;
  const room = `user:${job.user}`;
  // State and step changes leave a trace in the log (Debugger → Logs, "[jobs]").
  if (trace) {
    const listening = RealtimeManager.hasListeners(job.tenant, room);
    console.debug(`[jobs] ${job.title}: ${job.state}${job.step ? ` · ${job.step}` : ''} → ${job.tenant}/${room}${listening ? '' : ' (nobody listening)'}`);
  }
  // Only the lines added since the last event travel; the client appends them.
  const lines = job.log.slice(job.sentLines);
  job.sentLines = job.log.length;
  try {
    RealtimeManager.emit(job.tenant, room, ACTION, { ...publicJob(job, { withLog: false }), lines });
  } catch (e) {
    console.warn('[jobs] emit failed:', e?.message || e);
  }
}

/** Progress events are throttled; state changes and the end are sent at once. */
function emit(job: Job, { force = false } = {}) {
  if (force) return emitNow(job, { trace: true });
  if (now() - (job.lastEmit || 0) >= EMIT_EVERY_MS) return emitNow(job);
  if (!job.emitTimer) job.emitTimer = setTimeout(() => emitNow(job), EMIT_EVERY_MS);
}

function prune() {
  const finished = [...jobs.values()]
    .filter((j) => !['queued', 'running'].includes(j.state))
    .sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));
  for (const job of finished.slice(KEEP_FINISHED)) jobs.delete(job.id);
}

function addLine(job: Job, message: unknown, level = 'info') {
  const text = String(message ?? '').trim();
  if (!text) return;
  job.log.push({ t: now(), level, message: text });
  job.linesAdded = (job.linesAdded || 0) + 1;
  if (job.log.length > MAX_LOG) {
    const cut = job.log.length - MAX_LOG;
    job.log.splice(0, cut);
    job.sentLines = Math.max(0, job.sentLines - cut);
  }
}

/** Overall percent: clamped to 0-99 while running, and never back. */
function setPercent(job: Job, value: unknown) {
  let raw = Number(value) || 0;
  // Inside a span (one part of a bigger job), 0-100 maps onto that part.
  if (job.span) raw = job.span[0] + ((job.span[1] - job.span[0]) * raw) / 100;
  const v = Math.max(0, Math.min(99, Math.round(raw)));
  job.percent = Math.max(job.percent ?? 0, v);
}

/** A job record for work that runs elsewhere (a child process): see trackJob. */
function createJob({ kind, title, key = null, tenant, user, meta = null, on = null }: JobSpec & { tenant?: string | null; user?: string | null }): Job {
  const job: Job = {
    id: crypto.randomUUID(),
    kind, title: title || kind, key,
    tenant: tenant ?? loopar.tenantId ?? null,
    on,
    user: user ?? loopar.auth?.user?.() ?? null,
    meta,
    state: 'queued',
    step: null,
    progress: null,
    percent: null,
    range: null,
    result: null,
    error: null,
    log: [],
    sentLines: 0,
    startedAt: null,
    finishedAt: null,
    abort: new AbortController(),
  };
  jobs.set(job.id, job);
  prune();
  return job;
}

function runningWithKey(tenant: string | null, key: string | null): Job | null {
  if (!key) return null;
  for (const job of [...jobs.values(), ...remoteJobs.values()]) {
    if ((job.on ?? job.tenant) === tenant && job.key === key && ['queued', 'running'].includes(job.state)) return job;
  }
  return null;
}

/** Controls for a job's lifecycle (used by startJob and by external runners). */
function controls(job: Job): JobControls {
  return {
    id: job.id,
    signal: job.abort!.signal,
    start() {
      job.state = 'running';
      job.startedAt = now();
      emit(job, { force: true });
    },
    step(message, percent = null) {
      job.step = String(message ?? '');
      job.live = null;
      // A new step closes the previous one's counter.
      job.progress = null;
      job.range = null;
      if (percent != null) setPercent(job, percent);
      addLine(job, message, 'step');
      emit(job, { force: true });
    },
    /**
     * The work that follows is one part of the job, worth `from`-`to` of the
     * bar: its own 0-100 percents (steps, ranges) are scaled into it. Used to
     * chain operations that each report a whole 0-100 (a cascade of uninstalls).
     */
    span(from, to) {
      job.span = [Number(from) || 0, Number(to) || 0];
      setPercent(job, 0);
      emit(job);
    },
    /** Runs `fn` once per job (e.g. one safety snapshot for a whole cascade); later calls get its result. */
    async once(key, fn) {
      job.onceResults ||= new Map();
      if (!job.onceResults.has(key)) job.onceResults.set(key, fn());
      return await (job.onceResults.get(key) as ReturnType<typeof fn>);
    },
    range(from, to) {
      job.range = [Number(from) || 0, Number(to) || 0];
      setPercent(job, job.range[0]);
      emit(job);
    },
    log(message, level = 'info') {
      addLine(job, message, level);
      emit(job);
    },
    progress(done, total, label = null) {
      job.progress = { done: Number(done) || 0, total: Number(total) || 0, ...(label ? { label: String(label) } : {}) };
      const { done: d, total: t } = job.progress;
      if (t > 0) {
        const [from, to] = job.range || [0, 100];
        setPercent(job, from + ((to - from) * Math.min(d, t)) / t);
      }
      emit(job);
    },
    stoppable(value) {
      job.stoppable = value;
      emit(job);
    },
    live(text) {
      job.live = text;
      emit(job);
    },
    finish(result = null) {
      Object.assign(job, { live: null, stoppable: false });
      job.state = 'completed';
      job.percent = 100;
      job.result = result;
      job.finishedAt = now();
      emit(job, { force: true });
    },
    fail(failure) {
      const error = failure as { message?: string; link?: { label?: string; to?: string } } | null;
      Object.assign(job, { live: null, stoppable: false });
      job.state = 'failed';
      job.error = error?.message || String(failure || 'Failed');
      // Where to go from here, when the failure names it ({ label, to }).
      if (error?.link?.to) job.errorLink = { label: String(error.link.label || error.link.to), to: String(error.link.to) };
      addLine(job, job.error, 'error');
      job.finishedAt = now();
      emit(job, { force: true });
    },
  };
}

/**
 * Runs `run(ctl)` in the background, right after the caller returns. The
 * request's async context (tenant, user) carries over to the job.
 * Returns the public job (or the running one with the same `key`).
 */
export function startJob({ kind, title, key = null, meta = null, on = null, run }: JobSpec & { run: (ctl: JobControls) => unknown }): ReturnType<typeof publicJob> & { alreadyRunning?: boolean } {
  const tenant = loopar.tenantId ?? null;
  const works = on ?? tenant;
  const running = runningWithKey(works, key);
  if (running && running.tenant !== tenant) {
    // Someone else's: it can't be followed from here.
    throw Object.assign(new Error(on ? `"${on}" is already being updated from its own desk. Try again when it finishes.` : 'This site is being updated. Try again in a moment.'),
      { status: 503, code: 'APP_OPERATION_IN_PROGRESS', title: 'Updating', retryable: true });
  }
  if (running) return { ...publicJob(running), alreadyRunning: true };

  const job = createJob({ kind, title, key, tenant, meta, on });
  const ctl = controls(job);

  setImmediate(() => {
    jobContext.run(ctl, async () => {
      if (key && works) activeByTenant.set(works, ctl);
      ctl.start();
      try {
        ctl.finish((await run(ctl)) ?? null);
      } catch (e) {
        // Recorded with its stack, origin and the job's trail (Debugger → Errors);
        // the log line points there instead of repeating the stack.
        const rec = debugCollector.recordError(e, { source: 'job' });
        console.error(`[jobs] ${job.kind} "${job.title}" failed: ${e?.message || e}${rec ? ` (error ${rec.id})` : ''}`);
        ctl.fail(e);
      } finally {
        if (activeByTenant.get(works) === ctl) activeByTenant.delete(works);
      }
    });
  });

  return publicJob(job);
}

/**
 * A job whose work runs outside this process' async flow (e.g. a spawned
 * build). The caller drives it: start / log / step / progress / finish / fail.
 */
export function trackJob({ kind, title, key = null, meta = null }: JobSpec) {
  const job = createJob({ kind, title, key, meta });
  return { job: publicJob(job), ...controls(job) };
}

/** Asks a job to stop. False when it can't be stopped (now, or at all). */
export function stopJob(job: Job | null): boolean {
  if (!job?.stoppable || !['queued', 'running'].includes(job.state)) return false;
  // It runs in another core: that one has its controls.
  if (job.remote) broadcast('jobs:stop', { id: job.id });
  else job.abort?.abort();
  return true;
}
onCluster('jobs:stop', ({ id }: { id: string }) => { stopJob(jobs.get(id) ?? null); });

export function getJob(id: string): Job | null {
  return jobs.get(id) || remoteJobs.get(id) || null;
}

/** Jobs of a tenant (optionally of one user), newest first. */
export function listJobs({ tenant = loopar.tenantId, user = null, active = false }: { tenant?: string | null; user?: string | null; active?: boolean } = {}): Job[] {
  return [...jobs.values(), ...remoteJobs.values()]
    .filter((j) => j.tenant === tenant && (!user || j.user === user) && (!active || ['queued', 'running'].includes(j.state)))
    .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
}

/** May `user` follow this job? Its owner, or the Administrator, in the same tenant. */
export function canSeeJob(job: Job | null, { tenant = loopar.tenantId, user = loopar.auth?.user?.() }: { tenant?: string | null; user?: string | null } = {}): boolean {
  return !!job && job.tenant === tenant && (job.user === user || user === 'Administrator');
}

// ---- Reporting from inside a job ---------------------------------------------
// Outside a job, steps and counts draw a progress bar on a terminal
// (console-progress.ts) and do nothing elsewhere; log lines go nowhere.

/** The job running in this async context, as the Debugger attributes work to it. */
export function currentJobInfo() {
  const ctl = jobContext.getStore();
  const job = ctl ? jobs.get(ctl.id) : null;
  return job ? { id: job.id, kind: job.kind, title: job.title, user: job.user, tenant: job.tenant } : null;
}
debugCollector.setJobResolver(currentJobInfo);

export const currentJob = (): JobControls | null =>
  jobContext.getStore() || activeByTenant.get(loopar.tenantId ?? null) || null;
export const jobStep = (message: unknown, percent?: number | null) => {
  const job = currentJob();
  return job ? job.step(message, percent) : progressStep(message);
};
export const jobRange = (from: number, to: number) => currentJob()?.range(from, to);
export const jobLog = (message: unknown, level?: string) => currentJob()?.log(message, level);
export const jobProgress = (done: number, total: number, label?: string | null) => {
  const job = currentJob();
  return job ? job.progress(done, total, label) : progressCount(done, total, label);
};
/** The work that reported steps ended (closes the console bar; a job ends on its own). */
export const jobStepsDone = () => { if (!currentJob()) progressDone(); };

/**
 * Schema notices from the ORM (a column changed type, a key added…): a
 * running job keeps them in its log (the Desk and the Debugger show it);
 * outside one they are counted in the console bar's summary, or printed.
 * Installed as KnexORM.notice when a tenant initializes (loopar.ts): set here,
 * at load, it would meet db-env still initializing in some import orders.
 */
export const schemaNotice = (parts: unknown[]) => {
  const text = parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  const job = currentJob();
  if (job) {
    job.log(text);
    // The job's log lives in memory: the core's log keeps one line per table.
    return void countSchemaChange(text);
  }
  if (progressNotice()) return;
  console.log(parts);
};

// Schema changes made inside jobs, per table, written to the console (the
// core's log files) as one line shortly after they stop coming.
const schemaChanges = new Map<string, number>();
let schemaTimer: ReturnType<typeof setTimeout> | null = null;

function countSchemaChange(text: string) {
  const table = /^\[[\w-]+\] ([^.:]+)/.exec(text)?.[1] ?? 'schema';
  schemaChanges.set(table, (schemaChanges.get(table) || 0) + 1);
  if (schemaTimer) clearTimeout(schemaTimer);
  schemaTimer = setTimeout(() => {
    schemaTimer = null;
    const summary = [...schemaChanges].map(([t, n]) => `${t} (${n})`).join(', ');
    schemaChanges.clear();
    console.log(`[schema] changed: ${summary} — details in the job's log`);
  }, 500);
  (schemaTimer as any).unref?.();
}
export const jobSpan = (from: number, to: number) => currentJob()?.span(from, to);
/** `fn` once per job; outside a job it always runs. */
export const jobOnce = async <T>(key: string, fn: () => T | Promise<T>): Promise<T> => {
  const job = currentJob();
  return job ? await job.once(key, fn) : await fn();
};
