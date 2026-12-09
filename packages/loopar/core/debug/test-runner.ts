'use strict';

/**
 * Test runner shared by the TUI (Tests tab), the Debugger page and the
 * /api/Debugger/* surface. It runs the `node:test` suites (the framework's test/
 * and each app's apps/<app>/test/) in a CHILD
 * process — never inside the core: integration tests boot throwaway tenants
 * under sites/ and force-exit — and turns the NDJSON of test-reporter.ts
 * into a structured, incrementally updated run.
 *
 * Bare-mode safe (fs + child_process only): the TUI imports it without the
 * framework.
 *
 *   const run = runTests({ suite: 'unit', onEvent: (ev, state) => … });
 *   const result = await run.promise;      // same shape as run.state()
 *   run.cancel();
 *
 * Only files that listTestFiles() returns can be selected: a caller (the
 * API) can never point node at an arbitrary path.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { coreEnv } from '../config/core-config.ts';

const REPORTER = fileURLToPath(new URL('./test-reporter.ts', import.meta.url));

/**
 * Suites a run can ask for. Files are found by listTestFiles(): the
 * framework's own tests under test/ and each app's under apps/<app>/test/
 * (apps keep their tests in their own repo).
 */
export const TEST_SUITES = Object.freeze({
  all: 'every test file (framework + apps)',
  unit: 'pure modules, no tenant',
  integration: 'a real throwaway tenant',
});

/** Owner of the framework's own tests (test/ at the repo root). */
export const CORE_TESTS = 'core';

const MAX_TESTS = 5000;
const MAX_FAILURES = 500;
const MAX_OUTPUT = 400;
const toPosix = (p: string) => p.split(path.sep).join('/');

/** A test file of the repo, as listTestFiles() returns it. */
export interface TestFileEntry {
  file: string;
  app: string;
  suite: string;
}

export type TestStatus = 'pass' | 'fail' | 'skip' | 'todo' | 'cancelled';

interface RunCounts {
  tests: number;
  pass: number;
  fail: number;
  skip: number;
  todo: number;
  cancelled: number;
}

interface FileResult extends Omit<RunCounts, 'tests'> {
  file: string;
  status: string;
  durationMs: number;
}

export interface TestResult {
  name: string;
  path: string[];
  file: string | null;
  line?: number;
  status: TestStatus;
  durationMs: number | null;
}

interface OutputLine {
  stream: string;
  file: string | null;
  text: string;
}

/** One NDJSON line of test-reporter.ts. */
export interface ReporterEvent {
  type: string;
  file?: string;
  name?: string;
  nesting?: number;
  kind?: string;
  line?: number;
  skip?: boolean | string;
  todo?: boolean | string;
  durationMs?: number;
  text?: string;
  status?: string;
  error?: { failureType?: string; [key: string]: unknown } | null;
}

interface TestRunArgs {
  root: string;
  files: string[];
  suite: string | null;
  app?: string | null;
  namePattern?: string | null;
}

export interface RunTestsOptions {
  root?: string;
  files?: string[];
  suite?: string;
  app?: string | null;
  namePattern?: string | null;
  timeoutMs?: number;
  onEvent?: ((event: ReporterEvent, run: TestRun) => void) | null;
  env?: Record<string, string>;
}

export interface RunHandle {
  id: string;
  run: TestRun;
  promise: Promise<ReturnType<TestRun['toJSON']>>;
  state: (opts?: { brief?: boolean }) => ReturnType<TestRun['toJSON']>;
  cancel(): boolean;
  meta?: Record<string, unknown> & { tenant?: string };
}

type Classify = (file: string) => { app: string; suite: string };

function walkTests(dir: string, root: string, out: TestFileEntry[], classify: Classify) {
  let entries: fs.Dirent[] = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkTests(full, root, out, classify);
    else if (e.isFile() && /\.test\.(m?js|ts)$/.test(e.name)) {
      const file = toPosix(path.relative(root, full));
      out.push({ file, ...classify(file) });
    }
  }
}

/**
 * Every test file of the repo, as repo-relative posix paths:
 *   test/{unit,integration}/**           → app "core" (the framework)
 *   apps/<app>/test/**                   → app "<app>"; `unit/` subfolder = unit, else integration
 * Throwaway apps of test runs (apps/loopar-test-<pid>) are skipped.
 */
export function listTestFiles(root = process.cwd()): TestFileEntry[] {
  const out: TestFileEntry[] = [];
  walkTests(path.join(root, 'test'), root, out, (file) => {
    const suite = file.split('/')[1];
    return { app: CORE_TESTS, suite: suite === 'unit' || suite === 'integration' ? suite : 'other' };
  });

  let apps: fs.Dirent[] = [];
  try { apps = fs.readdirSync(path.join(root, 'apps'), { withFileTypes: true }); } catch { /* no apps */ }
  for (const a of apps) {
    if (!a.isDirectory() || a.name.startsWith('.') || TEST_APP.test(a.name)) continue;
    walkTests(path.join(root, 'apps', a.name, 'test'), root, out, (file) => ({
      app: a.name,
      suite: file.split('/').slice(3).includes('unit') ? 'unit' : 'integration',
    }));
  }
  return out.sort((a, b) => (a.app === b.app ? 0 : a.app === CORE_TESTS ? -1 : b.app === CORE_TESTS ? 1 : a.app.localeCompare(b.app)) || a.file.localeCompare(b.file));
}

/**
 * Files of a suite, optionally of one owner (`app`: "core" for the
 * framework, or an app name).
 */
export function selectTestFiles(root = process.cwd(), { suite = 'all', app = null }: { suite?: string; app?: string | null } = {}): string[] {
  return listTestFiles(root)
    .filter((f) => (suite === 'all' || f.suite === suite) && (!app || f.app === app))
    .map((f) => f.file);
}

/** Child env: the caller's, minus the PM2 process identity it may carry. */
function childEnv(extra: Record<string, string> = {}) {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
  for (const k of Object.keys(env)) {
    if (/^(pm_|PM2_|NODE_APP_INSTANCE$|unique_id$|axm_|automation$|autorestart$|exec_|instance_var$|vizion)/.test(k)) delete env[k];
  }
  // Started from inside a node:test process (our own unit test), the child
  // would otherwise report to that parent instead of through our reporter.
  delete env.NODE_TEST_CONTEXT;
  env.FORCE_COLOR = '0';
  return env;
}

// Throwaway tenants of integration tests (test/support/tenant.js and the
// install-wizard / install-rollback tests, which name their own).
const TEST_TENANT = /^__loopar_(test|wizard|rollback)_\d+__$/;
// Throwaway apps holding a test's own entities (core/testing: bootTestTenant({ entities })).
const TEST_APP = /^loopar-test-\d+$/;

function testTenantDirs(root: string) {
  let sites: string[] = [];
  let apps: string[] = [];
  try { sites = fs.readdirSync(path.join(root, 'sites')).filter((n) => TEST_TENANT.test(n)); } catch { /* none */ }
  try { apps = fs.readdirSync(path.join(root, 'apps')).filter((n) => TEST_APP.test(n)).map((n) => `app:${n}`); } catch { /* none */ }
  return [...sites, ...apps];
}

/**
 * Remove the test tenants a run left behind. teardown() removes its site, but
 * late async writes (theme, sessions) can recreate the folder after it — and
 * a leftover site is a tenant the registry would pick up.
 */
function removeLeftoverTenants(root: string, before: Set<string>) {
  const removed: string[] = [];
  for (const name of testTenantDirs(root)) {
    if (before.has(name)) continue;
    try {
      fs.rmSync(path.join(root, 'sites', name), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      removed.push(name);
    } catch { /* best effort */ }
  }
  // …the throwaway apps of their entities (apps/loopar-test-<pid>/)…
  let testApps: string[] = [];
  try { testApps = fs.readdirSync(path.join(root, 'apps')).filter((n) => TEST_APP.test(n) && !before.has(`app:${n}`)); } catch { /* none */ }
  for (const name of testApps) {
    try { fs.rmSync(path.join(root, 'apps', name), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); removed.push(name); } catch { /* best effort */ }
  }
  // …and the backups they left (backups/<test tenant>/).
  let backups: string[] = [];
  try { backups = fs.readdirSync(path.join(root, 'backups')).filter((n) => TEST_TENANT.test(n) && !before.has(n)); } catch { /* none */ }
  for (const name of backups) fs.rmSync(path.join(root, 'backups', name), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  return removed;
}

function realRoot(root: string) {
  try { return fs.realpathSync(root); } catch { return root; }
}

/** Repo-relative path of a reported file; `roots` = [root, realpath(root)] (symlinked tmp dirs on macOS). */
function relFile(roots: string[], file: string | undefined): string | null {
  if (!file) return null;
  const f = file.startsWith('file://') ? fileURLToPath(file) : file;
  if (!path.isAbsolute(f)) return toPosix(f);
  for (const r of roots) {
    const rel = path.relative(r, f);
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) return toPosix(rel);
  }
  return toPosix(f);
}

export class TestRun {
  declare root: string;
  declare roots: string[];
  declare id: string;
  declare status: string;
  declare startedAt: string;
  declare finishedAt: string | null;
  declare durationMs: number | null;
  declare exitCode: number | null;
  declare args: { files: string[]; suite: string | null; app: string | null; namePattern: string | null };
  declare counts: RunCounts;
  declare files: Record<string, FileResult>;
  declare tests: TestResult[];
  declare failures: (TestResult & { error: ReporterEvent['error'] })[];
  declare output: OutputLine[];
  declare current: { name: string; file: string | null } | null;

  constructor({ root, files, suite, app = null, namePattern }: TestRunArgs) {
    this.root = root;
    this.roots = [...new Set([root, realRoot(root)])];
    this.id = crypto.randomBytes(6).toString('hex');
    this.status = 'running';
    this.startedAt = new Date().toISOString();
    this.finishedAt = null;
    this.durationMs = null;
    this.exitCode = null;
    this.args = { files, suite, app, namePattern: namePattern || null };
    this.counts = { tests: 0, pass: 0, fail: 0, skip: 0, todo: 0, cancelled: 0 };
    this.files = {};
    this.tests = [];
    this.failures = [];
    this.output = [];
    this.current = null;
    this.#t0 = Date.now();
  }

  #t0: number;
  #stacks = new Map<string | null, string[]>();

  #file(file: string | null): FileResult {
    const key = file || '(runner)';
    return (this.files[key] ??= { file: key, status: 'running', pass: 0, fail: 0, skip: 0, todo: 0, cancelled: 0, durationMs: 0 });
  }

  #pushOutput(stream: string, text: unknown, file: string | null) {
    for (const line of String(text ?? '').split('\n')) {
      if (!line) continue;
      this.output.push({ stream, file: file || null, text: line.length > 2000 ? `${line.slice(0, 2000)}…` : line });
    }
    if (this.output.length > MAX_OUTPUT) this.output.splice(0, this.output.length - MAX_OUTPUT);
  }

  /** Apply one reporter event (as parsed from a NDJSON line). */
  apply(ev: ReporterEvent) {
    const file = relFile(this.roots, ev.file);
    switch (ev.type) {
      case 'start': {
        const stack = this.#stacks.get(file) || [];
        stack[ev.nesting] = ev.name;
        stack.length = ev.nesting + 1;
        this.#stacks.set(file, stack);
        this.current = { name: ev.name, file };
        this.#file(file);
        return;
      }
      case 'pass':
      case 'fail': {
        if (ev.kind === 'suite') return;
        const stack = this.#stacks.get(file) || [];
        const ancestors = stack.slice(0, ev.nesting);
        const cancelled = ev.type === 'fail' && /cancelled/i.test(ev.error?.failureType || '');
        const status = (ev.skip ? 'skip' : ev.todo ? 'todo' : cancelled ? 'cancelled' : ev.type) as TestStatus;
        const f = this.#file(file);
        f[status]++;
        f.durationMs = Math.round((f.durationMs + (ev.durationMs || 0)) * 100) / 100;
        this.counts.tests++;
        this.counts[status]++;
        const test: TestResult = {
          name: ev.name,
          path: ancestors.filter(Boolean),
          file,
          line: ev.line,
          status,
          durationMs: ev.durationMs != null ? Math.round(ev.durationMs * 100) / 100 : null,
        };
        if (this.tests.length < MAX_TESTS) this.tests.push(test);
        if (status === 'fail' && this.failures.length < MAX_FAILURES) this.failures.push({ ...test, error: ev.error || null });
        return;
      }
      case 'stdout':
      case 'stderr':
        this.#pushOutput(ev.type, ev.text, file);
        return;
      default:
        return;
    }
  }

  stderr(text: unknown) { this.#pushOutput('runner', text, null); }

  finish(status: string, exitCode: number | null) {
    this.status = status;
    this.exitCode = exitCode;
    this.finishedAt = new Date().toISOString();
    this.durationMs = Date.now() - this.#t0;
    this.current = null;
    for (const f of Object.values(this.files)) {
      f.status = f.fail > 0 ? 'failed' : f.cancelled > 0 ? 'cancelled' : 'passed';
    }
  }

  /** JSON-safe snapshot. `brief` drops the per-test list and the output. */
  toJSON({ brief = false } = {}) {
    const base = {
      id: this.id,
      status: this.status,
      startedAt: this.startedAt,
      finishedAt: this.finishedAt,
      durationMs: this.durationMs ?? Date.now() - this.#t0,
      exitCode: this.exitCode,
      args: this.args,
      counts: { ...this.counts },
      current: this.current,
      files: Object.values(this.files),
      failures: this.failures,
    };
    if (brief) return { ...base, files: undefined, failures: this.failures.map(({ name, path: p, file, line }) => ({ name, path: p, file, line })) };
    return { ...base, tests: this.tests, output: this.output };
  }
}

/**
 * Start a run.
 * @param {object}   opts
 * @param {string}   [opts.root=cwd]     repo root
 * @param {string[]} [opts.files]        subset of listTestFiles(); empty → `suite`
 * @param {string}   [opts.suite='all']  all | unit | integration
 * @param {string}   [opts.app]          only the tests of "core" (the framework) or of one app
 * @param {string}   [opts.namePattern]  --test-name-pattern
 * @param {number}   [opts.timeoutMs]    hard stop (default 15 min)
 * @param {Function} [opts.onEvent]      (event, run) after every applied event
 */
export function runTests({ root = process.cwd(), files = [], suite = 'all', app = null, namePattern = null, timeoutMs = 15 * 60 * 1000, onEvent = null, env = {} }: RunTestsOptions = {}): RunHandle {
  if (!TEST_SUITES[suite]) throw new Error(`Unknown test suite "${suite}" (all | unit | integration).`);

  const known = new Set(listTestFiles(root).map((f) => f.file));
  const selected = [...new Set((files || []).map((f) => toPosix(String(f))))];
  const unknown = selected.filter((f) => !known.has(f));
  if (unknown.length) throw new Error(`Not a test file of this repo: ${unknown.join(', ')}`);
  if (namePattern != null && (typeof namePattern !== 'string' || namePattern.length > 300)) {
    throw new Error('namePattern must be a string of at most 300 characters.');
  }

  const listing = listTestFiles(root);
  if (app && !selected.length && !listing.some((f) => f.app === app)) throw new Error(`No tests for "${app}" (core | an app with apps/${app}/test).`);
  const targets = selected.length ? selected : selectTestFiles(root, { suite, app });
  if (!targets.length) throw new Error(`No test files for suite "${suite}"${app ? ` of "${app}"` : ''}.`);

  const run = new TestRun({ root, files: selected, suite: selected.length ? null : suite, app: selected.length ? null : app, namePattern });
  const args = ['--test', '--test-force-exit', `--test-reporter=${REPORTER}`, '--test-reporter-destination=stdout'];
  if (namePattern) args.push(`--test-name-pattern=${namePattern}`);
  args.push(...targets);

  const tenantsBefore = new Set(testTenantDirs(root));
  const child = spawn(process.execPath, args, { cwd: root, env: childEnv(env), stdio: ['ignore', 'pipe', 'pipe'] });
  const notify = (ev: ReporterEvent) => { try { onEvent?.(ev, run); } catch { /* a broken listener never stops the run */ } };

  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let ev: ReporterEvent | null = null;
      try { ev = JSON.parse(line); } catch { run.stderr(line); notify({ type: 'output', text: line }); continue; }
      run.apply(ev);
      notify(ev);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { run.stderr(chunk); notify({ type: 'output', text: chunk }); });

  let stopReason: 'cancel' | 'timeout' | 'error' | null = null;
  const timer = setTimeout(() => { stopReason = 'timeout'; child.kill('SIGTERM'); }, timeoutMs);
  timer.unref?.();

  const promise = new Promise<ReturnType<TestRun['toJSON']>>((resolve) => {
    child.on('error', (err) => {
      run.stderr(err?.message || String(err));
      stopReason ??= 'error';
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const removed = removeLeftoverTenants(root, tenantsBefore);
      if (removed.length) run.stderr(`removed leftover test tenants: ${removed.join(', ')}`);
      const status = stopReason === 'cancel' ? 'cancelled'
        : stopReason === 'timeout' ? 'timeout'
        : stopReason === 'error' ? 'error'
        : run.counts.fail > 0 || code !== 0 ? 'failed' : 'passed';
      run.finish(status, code);
      notify({ type: 'done', status });
      resolve(run.toJSON());
    });
  });

  return {
    id: run.id,
    run,
    promise,
    state: (opts?: { brief?: boolean }) => run.toJSON(opts),
    cancel() {
      if (run.status !== 'running') return false;
      stopReason = 'cancel';
      child.kill('SIGTERM');
      return true;
    },
  };
}

/**
 * Test runs started from the core (Debugger page, API) are a development
 * tool: integration tests create and delete tenants under sites/, which a
 * production core must never do. (The TUI runs tests as the operator at the
 * terminal and is not bound by this.)
 */
export function testsAllowed() {
  return coreEnv() !== 'production';
}

/**
 * One-run-at-a-time manager for the core process (Debugger / API): keeps the
 * active run and the last few finished ones in memory.
 *
 * Runs belong to the tenant that started them (`meta.tenant`): another
 * tenant can't read, list or cancel them. Only one run executes at a time
 * for the whole core (they share the repo and the machine); a tenant that
 * hits a run of someone else just learns that one is in progress.
 */
/** Where a run's live progress goes (the tenant's Debugger page). */
export interface TestRunStream {
  wants?: (tenant: string) => boolean;
  publish: (tenant: string, action: string, payload: unknown) => void;
}

class TestRunManager {
  #active: RunHandle | null = null;
  #history: RunHandle[] = [];
  maxHistory = 10;
  /** Live progress to the tenant's Debugger (set by startCore). */
  stream: TestRunStream | null = null;

  get active() { return this.#active; }

  start(opts: RunTestsOptions = {}, meta: { tenant?: string; [key: string]: unknown } = {}): RunHandle {
    if (!testsAllowed()) {
      const err: Error & { status?: number; expose?: boolean } = new Error('Test runs are only available while the core runs in development mode.');
      err.status = 403;
      err.expose = true;
      throw err;
    }
    if (this.#active) {
      const mine = this.#active.meta?.tenant === meta.tenant;
      const err: Error & { status?: number; expose?: boolean } = new Error(mine
        ? `A test run is already in progress (${this.#active.id}).`
        : 'Another test run is in progress on this server; try again when it finishes.');
      err.status = 409;
      err.expose = true;
      throw err;
    }
    let handle: RunHandle | null = null;
    let sentTests = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Live progress, throttled: the snapshot plus only the tests finished
    // since the previous push (the page appends them to its list).
    const push = (final = false) => {
      timer = null;
      const stream = this.stream;
      if (!handle || !stream || !meta.tenant) return;
      try {
        if (stream.wants && !stream.wants(meta.tenant)) return;
        const run = handle.run;
        const tests = run.tests.slice(sentTests);
        sentTests = run.tests.length;
        stream.publish(meta.tenant, 'test', {
          run: { ...run.toJSON({ brief: true }), files: Object.values(run.files), failures: run.failures, output: run.output.slice(-200), meta: handle.meta },
          tests,
          final,
        });
      } catch { /* a closed socket never breaks the run */ }
    };
    const onEvent = (ev: ReporterEvent) => {
      if (ev.type === 'done') { if (timer) clearTimeout(timer); push(true); return; }
      timer ??= setTimeout(push, 250);
    };

    handle = runTests({ ...opts, onEvent });
    handle.meta = { ...meta, requestedAt: new Date().toISOString() };
    this.#active = handle;
    handle.promise.finally(() => {
      if (this.#active === handle) this.#active = null;
      this.#history.unshift(handle);
      this.#history.length = Math.min(this.#history.length, this.maxHistory);
    });
    return handle;
  }

  #of(tenant: string) {
    return [this.#active, ...this.#history].filter((h) => h && h.meta?.tenant === tenant);
  }

  /** A run of `tenant` by id; without id, its active or latest run. */
  get(id: string | null | undefined, tenant: string) {
    const runs = this.#of(tenant);
    return id ? runs.find((h) => h.id === id) ?? null : runs[0] ?? null;
  }

  list(tenant: string) {
    return this.#of(tenant).map((h) => ({ ...h.state({ brief: true }), meta: h.meta }));
  }

  /** Cancel a run of `tenant` (default: its active one). */
  cancel(id: string | null | undefined, tenant: string) {
    const h = this.get(id, tenant);
    return h ? h.cancel() : false;
  }

  /** Is the core's single active run one of `tenant`'s? */
  activeFor(tenant: string) {

    return this.#active?.meta?.tenant === tenant ? this.#active : null;
  }
}

export const testRuns = new TestRunManager();
