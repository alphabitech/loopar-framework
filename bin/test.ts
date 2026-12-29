#!/usr/bin/env bun
/**
 * Console test runner: the framework's tests (test/) and each app's
 * (apps/<app>/test/), one `bun test` process per file, several at a time
 * (one per CPU; --jobs=1 runs them one after another).
 *
 *   bun run test                    # the framework (test/)
 *   bun run test erp gym            # those apps only (core: the framework)
 *   bun run test --all              # the framework and every app
 *   bun run test erp --unit         # a suite of an owner (--unit | --integration)
 *   bun run test test/unit/geo.test.ts   # those files
 *   bun run test erp --verbose      # every log line, as it comes (one file at a time)
 *   bun run test --jobs=2           # files at the same time
 *
 * By default a passing file is one line; a failing file's results and output
 * are printed at the end, after the summary. On GitHub Actions each file's
 * results also go in a collapsed group.
 *
 * Test artifacts (sites, apps, backups named with a test pid) that earlier
 * runs left are removed first; Ctrl+C stops the file in progress and removes
 * what it left (core/testing/leftovers.ts).
 *   bun run test -- -t invoice      # anything after `--` goes to bun test
 *
 * Same file discovery as the TUI and the Debugger
 * (packages/loopar/core/debug/test-runner.ts).
 */
import { listTestFiles, runPool, selectTestFiles, testJobs, TEST_TIMEOUT_MS } from "loopar/core/debug/test-runner";
import { sweepTestLeftovers } from "loopar/core/testing/leftovers";

const argv = process.argv.slice(2);
const sep = argv.indexOf("--");
const own = sep >= 0 ? argv.slice(0, sep) : argv;
const passThrough = sep >= 0 ? argv.slice(sep + 1) : [];

const verbose = own.includes("--verbose");
const all = own.includes("--all");
const suite = own.includes("--unit") ? "unit" : own.includes("--integration") ? "integration" : "all";
const jobsArg = Number(own.find((a) => a.startsWith("--jobs="))?.slice("--jobs=".length));
// --verbose prints every line as it comes: one file at a time, or they would mix.
const jobs = verbose ? 1 : jobsArg >= 1 ? Math.floor(jobsArg) : testJobs();
const root = process.cwd();
const named = own.filter((a) => !a.startsWith("--"));
const owners = named.filter((a) => !a.includes("/"));
const paths = named.filter((a) => a.includes("/")).map((a) => a.replace(/^\.\//, ""));

const there = listTestFiles(root);
const missing = paths.filter((p) => !there.some((f) => f.file === p));
if (missing.length) {
  console.error(`Not a test file: ${missing.join(", ")}.`);
  process.exit(1);
}
const known = new Set(there.map((f) => f.app));
const unknown = owners.filter((o) => !known.has(o));
if (unknown.length) {
  console.error(`No tests for: ${unknown.join(", ")}. Owners with tests: ${[...known].join(", ")}.`);
  process.exit(1);
}

// No owner named: the framework's own tests. Apps are asked for by name, or --all.
const files = all
  ? selectTestFiles(root, { suite })
  : [...new Set([...paths, ...(owners.length || paths.length ? owners : ["core"]).flatMap((app) => selectTestFiles(root, { suite, app }))])];
if (!files.length) {
  console.error("No test files match.");
  process.exit(1);
}

// What interrupted or crashed runs left: removed before anything starts.
const reportSwept = (removed: string[]) => {
  if (removed.length) console.log(`removed leftover test artifacts: ${removed.join(", ")}`);
};
reportSwept(sweepTestLeftovers(root));

// The files in progress and every test process of this run (for the sweep).
const current = new Set<ReturnType<typeof Bun.spawn>>();
const childPids: number[] = [];
const track = <T extends ReturnType<typeof Bun.spawn>>(child: T): T => {
  current.add(child);
  void child.exited.then(() => current.delete(child));
  if (child.pid) childPids.push(child.pid);
  return child;
};

let interrupted = false;
const interrupt = async () => {
  if (interrupted) return;
  interrupted = true;
  console.log("\n\ninterrupted: stopping the files in progress…");
  // Ctrl+C reaches the child too; a kill from elsewhere may not.
  const stopping = [...current];
  for (const child of stopping) try { child.kill("SIGTERM"); } catch { /* already gone */ }
  await Promise.allSettled(stopping.map((child) => child.exited));
  reportSwept(sweepTestLeftovers(root, { alsoPids: childPids }));
  process.exit(130);
};
process.on("SIGINT", interrupt);
process.on("SIGTERM", interrupt);

const command = (file: string) => [process.execPath, "test", `--timeout=${TEST_TIMEOUT_MS}`, ...passThrough, `./${file}`];

async function runLoud(file: string) {
  // Every log line as it comes (no install progress bars).
  const child = track(Bun.spawn(command(file), { cwd: root, stdio: ["inherit", "inherit", "inherit"], env: { ...process.env, LOOPAR_PROGRESS: "off" } }));
  return (await child.exited) ?? 1;
}

// A test's own result lines; everything else (install and boot logs) is kept
// and shown only if the file fails.
// Colored (a terminal) bun test marks them ✓ ✗ » ✎; plain, (pass) (fail)…
const RESULT = /^(\((pass|fail|skip|todo)\)|[✓✗»✎] )|^\s*\d+ (pass|fail|skip|todo)\b|^Ran \d+ tests?/;
const color = !!process.stdout.isTTY;
const ci = process.env.GITHUB_ACTIONS === "true";
const plain = (line: string) => line.replace(/\x1b\[[0-9;]*m/g, "");
const ANSI = { cyan: 36, green: 32, red: 31, yellow: 33 } as const;
const paint = (style: keyof typeof ANSI, text: string) => color ? `\x1b[${ANSI[style]}m${text}\x1b[0m` : text;
const clearLine = color ? "\r\x1b[2K" : "";

type Run = { code: number; results: string[]; output: string[] };

async function runQuiet(file: string): Promise<Run> {
  const child = track(Bun.spawn(command(file), { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: {
    ...process.env,
    FORCE_COLOR: color ? "1" : "0",
    // The output is captured; installs draw one line straight on the terminal
    // that is erased when they end (core/jobs/console-progress.ts). Not with
    // several files at once: they would write over each other.
    ...(jobs > 1 ? { LOOPAR_PROGRESS: "off" } : color ? { LOOPAR_PROGRESS: "transient", LOOPAR_PROGRESS_TTY: "/dev/tty", COLUMNS: String(process.stdout.columns || 100) } : {}),
  } }));
  const results: string[] = [];
  const output: string[] = [];
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder();
    let rest = "";
    for await (const part of stream) {
      const lines = (rest + decoder.decode(part, { stream: true })).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) (RESULT.test(plain(line)) ? results : output).push(line);
    }
    if (rest) output.push(rest);
  };
  await Promise.all([read(child.stdout), read(child.stderr)]);
  return { code: (await child.exited) ?? 1, results, output };
}

// One process per file: integration files each own a throwaway tenant.
// A passing file is one line; a failing file's results and output are printed
// at the end, after the summary, so the last thing on screen is what to read.
// On GitHub each file's results sit in a collapsed group.
const failed: { file: string; run: Run }[] = [];
const started = Date.now();
let done = 0;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
/** On a terminal, the line being worked on; the next result line replaces it. */
const showRunning = (file: string) => {
  if (!color || verbose || done === files.length) return;
  const what = jobs > 1 ? `${current.size} running, ${done}/${files.length} done` : `[${done + 1}/${files.length}] ${file}`;
  process.stdout.write(clearLine + paint("cyan", `▶ ${what}`));
};
async function runOne(file: string) {
  const t0 = Date.now();
  let code: number;
  if (verbose) {
    console.log(paint("cyan", `\n▶ [${done + 1}/${files.length}] ${file}`));
    code = await runLoud(file);
  } else {
    const running = runQuiet(file);
    showRunning(file);
    const run = await running;
    // Interrupted: interrupt() cleans up and exits; the rest is not a result.
    if (interrupted) return;
    code = run.code;
    if (code !== 0) failed.push({ file, run });
    if (ci) {
      console.log(`::group::${file}`);
      console.log(run.results.map((l) => `  ${l}`).join("\n"));
      console.log("::endgroup::");
    }
  }
  if (verbose && code !== 0) failed.push({ file, run: { code, results: [], output: [] } });
  // Numbered as they finish.
  const place = `[${++done}/${files.length}] ${file}`;
  console.log(clearLine + paint(code === 0 ? "green" : "red", `${code === 0 ? "✓" : "✗"} ${place} — ${seconds(Date.now() - t0)}`));
  showRunning(file);
}
await runPool(root, files, jobs, runOne, () => interrupted);
// interrupt() is cleaning up and exits the process itself.
if (interrupted) await new Promise(() => {});

// Late writes after a teardown (theme, sessions) can leave a folder behind.
reportSwept(sweepTestLeftovers(root, { alsoPids: childPids }));

console.log(paint(failed.length ? "red" : "green", `\n${files.length - failed.length}/${files.length} test files passed in ${seconds(Date.now() - started)}.`));
if (failed.length) {
  for (const { file, run } of failed) {
    if (!run.results.length && !run.output.length) continue; // --verbose: already printed
    // Boot logs and the error first, the file's results last: (fail) at the bottom.
    console.log(paint("red", `\n── ${file} ──`));
    if (run.output.length) console.log(run.output.join("\n"));
    if (run.results.length) console.log(run.results.map((l) => `  ${l}`).join("\n"));
  }
  console.log(paint("red", `\nFailed:\n${failed.map((f) => `  ${f.file}`).join("\n")}`));
  process.exit(1);
}
