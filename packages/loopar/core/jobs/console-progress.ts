/**
 * A job's progress in a terminal, for work that runs outside a job (an app
 * installed by a test, a script): jobStep / jobProgress (core/jobs/jobs.ts)
 * draw here instead of doing nothing.
 *
 * LOOPAR_PROGRESS chooses how:
 *   (unset)     on a terminal, one bar per step, closed with its summary:
 *                 ▸ Writing 129 documents
 *                   [██████████░░░░░░░░░░░░░░░░] 50/129 · Entity:Sale
 *                 ✓ Writing 129 documents — 129 · 12 schema changes · 3.4s
 *               While a step runs, console log/info lines are left out and
 *               warnings counted in its summary. Not on a terminal: nothing.
 *   off         nothing: every log line as it comes.
 *   transient   one line that is redrawn and erased when the work ends,
 *               written to LOOPAR_PROGRESS_TTY (a path, e.g. /dev/tty) or
 *               stdout. `bun run test` uses it: the test's own output is
 *               captured, the install shows it is moving.
 */
import fs from 'node:fs';

type Mode = 'off' | 'lines' | 'transient';
type Step = { title: string; startedAt: number; done: number; total: number; label: string; notices: number; warnings: number; hidden: number };

const WIDTH = 26;
const REDRAW_MS = 80;

let mode: Mode | null = null;
let sink: ((text: string) => void) | null = null;
let step: Step | null = null;
/** The app being installed / updated / uninstalled (transient line's prefix). */
let context = '';
let drawn = false;
let lastDraw = 0;
let hooked = false;

function currentMode(): Mode {
  if (mode) return mode;
  const asked = process.env.LOOPAR_PROGRESS;
  mode = asked === 'off' ? 'off'
    : asked === 'transient' ? 'transient'
    : process.stdout.isTTY ? 'lines' : 'off';
  return mode;
}

function write(text: string) {
  if (!sink) {
    const tty = process.env.LOOPAR_PROGRESS_TTY;
    if (tty) {
      try {
        const fd = fs.openSync(tty, 'w');
        sink = (t) => { try { fs.writeSync(fd, t); } catch { /* terminal gone */ } };
      } catch {
        mode = 'off';
        sink = () => {};
      }
    } else {
      sink = (t) => process.stdout.write(t);
    }
  }
  sink(text);
}

const dim = (t: string) => `\x1b[2m${t}\x1b[0m`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const columns = () => process.stdout.columns || Number(process.env.COLUMNS) || 100;

function clearLine() {
  if (drawn) write('\r\x1b[2K');
  drawn = false;
}

/** One line, never wrapped (a wrapped line can't be cleared with \r). */
function fit(line: string) {
  const visible = line.replace(/\x1b\[[0-9;]*m/g, '');
  return visible.length > columns() - 1 ? visible.slice(0, columns() - 2) + '…' : line;
}

function bar(s: Step) {
  const ratio = s.total ? Math.min(1, s.done / s.total) : 0;
  const full = Math.round(ratio * WIDTH);
  return `[${'█'.repeat(full)}${'░'.repeat(WIDTH - full)}] ${s.done}/${s.total}`;
}

function draw(force = false) {
  if (!step) return;
  const now = Date.now();
  if (!force && now - lastDraw < REDRAW_MS) return;
  lastDraw = now;
  let line: string;
  if (currentMode() === 'transient') {
    const head = `  ⟳ ${context ? `${context} · ` : ''}${step.title}`;
    line = step.total ? `${head} ${bar(step)}${step.label ? dim(` · ${step.label}`) : ''}` : head;
  } else {
    if (!step.total) return;
    line = `  ${bar(step)}${step.label ? dim(` · ${step.label}`) : ''}`;
  }
  write(`\r\x1b[2K${fit(line)}`);
  drawn = true;
}

/** While a step runs (lines mode): log/info left out, warnings counted. */
function hookConsole() {
  if (hooked) return;
  hooked = true;
  for (const method of ['log', 'info', 'debug', 'warn', 'error'] as const) {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      if (!step || currentMode() !== 'lines') return original(...args);
      if (method === 'warn' || method === 'error') step.warnings++;
      else step.hidden++;
    };
  }
}

function finish() {
  if (!step) return;
  clearLine();
  if (currentMode() === 'lines') {
    const parts = [];
    if (step.total) parts.push(String(step.total));
    if (step.notices) parts.push(`${step.notices} schema change${step.notices === 1 ? '' : 's'}`);
    if (step.warnings) parts.push(`${step.warnings} warning${step.warnings === 1 ? '' : 's'} (LOOPAR_PROGRESS=off shows them)`);
    parts.push(seconds(Date.now() - step.startedAt));
    write(`✓ ${step.title} ${dim(`— ${parts.join(' · ')}`)}\n`);
  }
  step = null;
}

/** A new step: the previous one closes (with its summary on a terminal). */
export function progressStep(message: unknown) {
  if (currentMode() === 'off') return;
  if (currentMode() === 'lines') hookConsole();
  finish();
  const title = String(message ?? '').trim();
  if (!title) return;
  const app = /^(Installing|Updating|Uninstalling) ([\w-]+)/.exec(title);
  if (app) context = app[2];
  if (currentMode() === 'lines') write(`▸ ${title}\n`);
  step = { title, startedAt: Date.now(), done: 0, total: 0, label: '', notices: 0, warnings: 0, hidden: 0 };
  draw(true);
}

/** `done` of `total`, with what is being worked on. */
export function progressCount(done: number, total: number, label?: string | null) {
  if (currentMode() === 'off' || !step) return;
  step.done = Number(done) || 0;
  step.total = Number(total) || 0;
  step.label = label ? String(label) : '';
  draw(step.done >= step.total);
}

/**
 * A schema notice while a step runs: counted in its summary instead of
 * printed. False when no step is open (the caller prints it).
 */
export function progressNotice(): boolean {
  // Transient: the output is captured elsewhere (bun run test), keep it whole.
  if (currentMode() !== 'lines' || !step) return false;
  step.notices++;
  return true;
}

/** The work ended: close the open step and erase the transient line. */
export function progressDone() {
  finish();
  context = '';
}
