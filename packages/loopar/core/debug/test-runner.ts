'use strict';

/**
 * Test runner shared by the TUI (Tests tab), the Debugger page, `bun run test`
 * and the /api/Debugger/* surface. It runs the test files (the framework's
 * test/ and each app's apps/<app>/test/, written with node:test, which Bun
 * runs) with `bun test` in CHILD processes — never inside the core:
 * integration tests boot throwaway tenants under sites/. One process per file:
 * `bun test` shares one process between the files it is given, and each
 * integration file owns its tenant. Several files run at once (testJobs()). Each file's JUnit report becomes
 * events of a structured, incrementally updated run.
 *
 * Bare-mode safe (fs + child_process only): the TUI imports it without the
 * framework.
 *
 *   const run = runTests({ suite: 'unit', onEvent: (ev, state) => … });
 *   const result = await run.promise;      // same shape as run.state()
 *   run.cancel();
 *
 * Only files that listTestFiles() returns can be selected: a caller (the
 * API) can never point the runtime at an arbitrary path.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { coreEnv } from '../config/core-config.ts';
import { TEST_APP_PATTERN, sweepTestLeftovers } from '../testing/leftovers.ts';

/** Per-test timeout: integration tests boot a tenant (Bun's default is 5 s). */
export const TEST_TIMEOUT_MS = 120_000;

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

/**
 * Test files run at the same time (one process each; their artifacts carry
 * the pid, so they never meet): one per CPU, one per GB of memory at most.
 * LOOPAR_TEST_JOBS overrides it (1: one file after another).
 */
export function testJobs(): number {
  const asked = Math.floor(Number(process.env.LOOPAR_TEST_JOBS));
  if (asked >= 1) return asked;
  return Math.max(1, Math.min(os.availableParallelism(), Math.floor(os.totalmem() / 1024 ** 3)));
}

/**
 * A file whose header says `@test-alone` changes something every test reads
 * (a file of a repo app): it runs by itself, after the others.
 */
export function runsAlone(root: string, file: string): boolean {
  try { return /^\s*(\/\/|\/?\*+)\s*@test-alone\b/m.test(fs.readFileSync(path.join(root, file), 'utf8')); } catch { return false; }
}

/**
 * Run `one` over the files, `jobs` at a time, then those that run alone, one
 * by one. `stopped` is asked before each file.
 */
export async function runPool(root: string, files: string[], jobs: number, one: (file: string) => Promise<void>, stopped: () => boolean = () => false) {
  const alone = files.filter((f) => runsAlone(root, f));
  for (const [group, size] of [[files.filter((f) => !alone.includes(f)), jobs], [alone, 1]] as const) {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(Math.max(1, size), group.length) }, async () => {
      while (next < group.length && !stopped()) await one(group[next++]);
    }));
  }
}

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

/** One event of a run (from a file's JUnit report, or the runner itself). */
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
  /** Files at the same time (default testJobs()). */
  jobs?: number;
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
    if (!a.isDirectory() || a.name.startsWith('.') || TEST_APP_PATTERN.test(a.name)) continue;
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

/** Child env: the caller's, minus the supervised-process identity it may carry. */
function childEnv(extra: Record<string, string> = {}) {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
  for (const k of Object.keys(env)) {
    if (/^(LOOPAR_PROCESS_NAME$|LOOPAR_LOG_)/.test(k)) delete env[k];
  }
  env.FORCE_COLOR = '0';
  env.NO_COLOR = '1';
  return env;
}

// ─── JUnit (bun test --reporter=junit) → events ─────────────────────────────

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : XML_ENTITIES[e.toLowerCase()]);

function xmlAttrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) out[m[1]] = unescapeXml(m[2]);
  return out;
}

/**
 * The tests of one file's JUnit report, as runner events. Nested
 * <testsuite> elements (describe blocks) become the test's ancestors.
 */
export function junitEvents(xml: string, file: string): ReporterEvent[] {
  const events: ReporterEvent[] = [];
  const suites: string[] = [];
  let current: { attrs: Record<string, string>; failure: { attrs: Record<string, string>; text: string } | null; skipped: boolean } | null = null;
  const tags = /<(\/?)(testsuites|testsuite|testcase|failure|error|skipped)\b([^>]*?)(\/?)>|<\/(failure|error)>/g;
  let failureStart = -1;
  let m: RegExpExecArray | null;
  while ((m = tags.exec(xml))) {
    const [whole, closing, name, rest, selfClosing, endFailure] = m;
    if (endFailure) {
      if (current?.failure && failureStart >= 0) current.failure.text = unescapeXml(xml.slice(failureStart, m.index)).trim();
      failureStart = -1;
      continue;
    }
    if (name === 'testsuite') {
      if (closing) suites.pop();
      else if (!selfClosing) suites.push(xmlAttrs(rest).name || '');
      continue;
    }
    if (name === 'testcase') {
      if (closing || selfClosing) {
        const tc = closing ? current : { attrs: xmlAttrs(rest), failure: null, skipped: false };
        if (tc) {
          // suites[0] is the file itself; deeper ones are describe blocks.
          const ancestors = suites.slice(1);
          const nesting = ancestors.length;
          ancestors.forEach((n, i) => events.push({ type: 'start', file, name: n, nesting: i }));
          const base = { file, name: tc.attrs.name, nesting, kind: 'test', line: Number(tc.attrs.line) || undefined, durationMs: Math.round(Number(tc.attrs.time || 0) * 100000) / 100 };
          events.push({ type: 'start', file, name: tc.attrs.name, nesting });
          if (tc.failure) {
            const text = tc.failure.text || tc.failure.attrs.message || '';
            events.push({ ...base, type: 'fail', error: { failureType: 'testCodeFailure', name: tc.failure.attrs.type || null, message: tc.failure.attrs.message || text.split('\n')[0], stack: text } });
          } else {
            events.push({ ...base, type: 'pass', skip: tc.skipped });
          }
        }
        current = null;
      } else {
        current = { attrs: xmlAttrs(rest), failure: null, skipped: false };
      }
      continue;
    }
    if (!current) continue;
    if (name === 'skipped') current.skipped = true;
    else if ((name === 'failure' || name === 'error') && !closing) {
      current.failure = { attrs: xmlAttrs(rest), text: '' };
      failureStart = selfClosing ? -1 : m.index + whole.length;
    }
  }
  return events;
}

/**
 * Remove the test artifacts a run left behind (core/testing/leftovers.ts).
 * teardown() removes its site, but late async writes (theme, sessions) can
 * recreate the folder after it, and an interrupted run never tears down —
 * a leftover site is a tenant the registry would pick up.
 */
function removeLeftoverTenants(root: string, finished: number[] = []) {
  return sweepTestLeftovers(root, { alsoPids: finished });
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
 * @param {number}   [opts.jobs]         files at the same time (default testJobs())
 * @param {Function} [opts.onEvent]      (event, run) after every applied event
 */
export function runTests({ root = process.cwd(), files = [], suite = 'all', app = null, namePattern = null, timeoutMs = 15 * 60 * 1000, jobs = testJobs(), onEvent = null, env = {} }: RunTestsOptions = {}): RunHandle {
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
  const notify = (ev: ReporterEvent) => { try { onEvent?.(ev, run); } catch { /* a broken listener never stops the run */ } };
  // What earlier runs left (interrupted, killed, crashed) goes first.
  const swept = removeLeftoverTenants(root);
  const reportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loopar-tests-'));

  const running = new Set<ReturnType<typeof spawn>>();
  const stopAll = () => { for (const child of running) child.kill('SIGTERM'); };
  // The test processes of this run: finished by the end, even if not reaped yet.
  const childPids: number[] = [];
  let stopReason: 'cancel' | 'timeout' | 'error' | null = null;
  let lastCode: number | null = 0;
  const timer = setTimeout(() => { stopReason = 'timeout'; stopAll(); }, timeoutMs);
  timer.unref?.();

  const output = (stream: 'stdout' | 'stderr', file: string, chunk: string) => {
    const ev: ReporterEvent = { type: stream, file, text: chunk };
    run.apply(ev);
    notify(ev);
  };

  /** One file → its own `bun test` process; its JUnit report → events. */
  const runFile = (file: string, i: number) => new Promise<number | null>((resolve) => {
    const report = path.join(reportDir, `${i}.xml`);
    const args = ['test', `--timeout=${TEST_TIMEOUT_MS}`, '--reporter=junit', `--reporter-outfile=${report}`];
    if (namePattern) args.push(`--test-name-pattern=${namePattern}`);
    args.push(`./${file}`);
    run.apply({ type: 'start', file, name: file, nesting: 0 });
    const child = spawn(process.execPath, args, { cwd: root, env: childEnv(env), stdio: ['ignore', 'pipe', 'pipe'] });
    running.add(child);
    if (child.pid) childPids.push(child.pid);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk) => output('stdout', file, chunk));
    // bun test writes its own progress (✓ / ✗ lines, summary) to stderr.
    child.stderr?.on('data', (chunk) => output('stderr', file, chunk));
    child.on('error', (err) => { running.delete(child); run.stderr(err?.message || String(err)); stopReason ??= 'error'; });
    child.on('close', (code) => {
      running.delete(child);
      let xml = '';
      try { xml = fs.readFileSync(report, 'utf8'); } catch { /* crashed before writing it */ }
      const events = junitEvents(xml, file);
      for (const ev of events) { run.apply(ev); notify(ev); }
      if (!events.some((e) => e.type === 'pass' || e.type === 'fail') && code !== 0) {
        // The file never got to its tests (a syntax or import error): one failure for it.
        const ev: ReporterEvent = { type: 'fail', file, name: file, nesting: 0, kind: 'test', error: { failureType: 'fileFailure', name: null, message: `${file} exited with code ${code} before reporting its tests (see the output)`, stack: null } };
        run.apply(ev);
        notify(ev);
      }
      resolve(code);
    });
  });

  const promise = (async () => {
    await runPool(root, targets, jobs, async (file) => {
      const code = await runFile(file, targets.indexOf(file));
      if (code !== 0) lastCode = code;
    }, () => !!stopReason);
    clearTimeout(timer);
    try { fs.rmSync(reportDir, { recursive: true, force: true }); } catch { /* tmp */ }
    const removed = [...swept, ...removeLeftoverTenants(root, childPids)];
    if (removed.length) run.stderr(`removed leftover test artifacts: ${removed.join(', ')}`);
    const status = stopReason === 'cancel' ? 'cancelled'
      : stopReason === 'timeout' ? 'timeout'
      : stopReason === 'error' ? 'error'
      : run.counts.fail > 0 || lastCode !== 0 ? 'failed' : 'passed';
    run.finish(status, stopReason ? null : lastCode);
    notify({ type: 'done', status });
    return run.toJSON();
  })();

  return {
    id: run.id,
    run,
    promise,
    state: (opts?: { brief?: boolean }) => run.toJSON(opts),
    cancel() {
      if (run.status !== 'running') return false;
      stopReason = 'cancel';
      stopAll();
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
  /** Every tenant (a server run — one started from the terminal — goes to all their Debuggers). */
  tenants?: () => string[];
}

/** What every live push carries: the run's snapshot, the tests finished since the last push, and whether it is the last one. */
export interface TestRunPush {
  run: Record<string, any>;
  tests: unknown[];
  final: boolean;
}

class TestRunManager {
  #active: RunHandle | null = null;
  #history: RunHandle[] = [];
  #watchers = new Set<(push: TestRunPush) => void>();
  maxHistory = 10;
  /** Live progress to the tenant's Debugger (set by startCore). */
  stream: TestRunStream | null = null;

  get active() { return this.#active; }

  /**
   * Every push of every run, whoever started it (the terminal follows the
   * core's runs through this, test-ipc.ts). Returns the unsubscribe.
   */
  watch(fn: (push: TestRunPush) => void) {
    this.#watchers.add(fn);
    return () => { this.#watchers.delete(fn); };
  }

  /** The active run, or the latest one, whoever started it. */
  current() {
    return this.#active ?? this.#history[0] ?? null;
  }

  /**
   * A tenant sees its own runs and the server's (meta.server: started from
   * the terminal, they belong to no tenant).
   */
  #visible(h: RunHandle | null, tenant: string) {
    return !!h && (h.meta?.server === true || h.meta?.tenant === tenant);
  }

  start(opts: RunTestsOptions = {}, meta: { tenant?: string; server?: boolean; [key: string]: unknown } = {}): RunHandle {
    if (!testsAllowed()) {
      const err: Error & { status?: number; expose?: boolean } = new Error('Test runs are only available while the core runs in development mode.');
      err.status = 403;
      err.expose = true;
      throw err;
    }
    if (this.#active) {
      const mine = meta.server === true || this.#visible(this.#active, meta.tenant);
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
      if (!handle) return;
      const run = handle.run;
      const tests = run.tests.slice(sentTests);
      sentTests = run.tests.length;
      const payload: TestRunPush = {
        run: { ...run.toJSON({ brief: true }), files: Object.values(run.files), failures: run.failures, output: run.output.slice(-200), meta: handle.meta },
        tests,
        final,
      };
      // The Debuggers that see it: its tenant's, or every tenant's for a server run.
      const stream = this.stream;
      const targets = meta.server === true ? (stream?.tenants?.() ?? []) : meta.tenant ? [meta.tenant] : [];
      for (const tenant of targets) {
        try {
          if (stream.wants && !stream.wants(tenant)) continue;
          stream.publish(tenant, 'test', payload);
        } catch { /* a closed socket never breaks the run */ }
      }
      for (const fn of this.#watchers) {
        try { fn(payload); } catch { /* a watcher never breaks the run */ }
      }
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
    return [this.#active, ...this.#history].filter((h) => this.#visible(h, tenant));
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
    return this.#visible(this.#active, tenant) ? this.#active : null;
  }

  /** Cancel the active run, whoever started it (the terminal's Stop). */
  cancelActive() {
    return this.#active ? this.#active.cancel() : false;
  }
}

export const testRuns = new TestRunManager();
