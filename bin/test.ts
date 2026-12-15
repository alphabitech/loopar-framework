#!/usr/bin/env bun
/**
 * Console test runner: the framework's tests (test/) and each app's
 * (apps/<app>/test/), one `bun test` process per file.
 *
 *   bun run test                    # everything
 *   bun run test core               # the framework only (test/)
 *   bun run test erp gym            # those apps only
 *   bun run test erp --unit         # a suite of an owner (--unit | --integration)
 *   bun run test erp --verbose      # every log line (default: test results only;
 *                                   # a failing file prints its whole output)
 *   bun run test -- -t invoice      # anything after `--` goes to bun test
 *
 * Same file discovery as the TUI and the Debugger
 * (packages/loopar/core/debug/test-runner.ts).
 */
import { listTestFiles, selectTestFiles, TEST_TIMEOUT_MS } from "loopar/core/debug/test-runner";

const argv = process.argv.slice(2);
const sep = argv.indexOf("--");
const own = sep >= 0 ? argv.slice(0, sep) : argv;
const passThrough = sep >= 0 ? argv.slice(sep + 1) : [];

const verbose = own.includes("--verbose");
const suite = own.includes("--unit") ? "unit" : own.includes("--integration") ? "integration" : "all";
const owners = own.filter((a) => !a.startsWith("--"));
const root = process.cwd();

const known = new Set(listTestFiles(root).map((f) => f.app));
const unknown = owners.filter((o) => !known.has(o));
if (unknown.length) {
  console.error(`No tests for: ${unknown.join(", ")}. Owners with tests: ${[...known].join(", ")}.`);
  process.exit(1);
}

const files = owners.length
  ? owners.flatMap((app) => selectTestFiles(root, { suite, app }))
  : selectTestFiles(root, { suite });
if (!files.length) {
  console.error("No test files match.");
  process.exit(1);
}

const command = (file: string) => [process.execPath, "test", `--timeout=${TEST_TIMEOUT_MS}`, ...passThrough, `./${file}`];

async function runLoud(file: string) {
  // Every log line as it comes (no install progress bars).
  const child = Bun.spawn(command(file), { cwd: root, stdio: ["inherit", "inherit", "inherit"], env: { ...process.env, LOOPAR_PROGRESS: "off" } });
  return (await child.exited) ?? 1;
}

// A test's own result lines; everything else (install and boot logs) is kept
// and printed only if the file fails.
// Colored (a terminal) bun test marks them ✓ ✗ » ✎; plain, (pass) (fail)…
const RESULT = /^(\((pass|fail|skip|todo)\)|[✓✗»✎] )|^\s*\d+ (pass|fail|skip|todo)\b|^Ran \d+ tests?/;
const color = !!process.stdout.isTTY;
const plain = (line: string) => line.replace(/\x1b\[[0-9;]*m/g, "");
const ANSI = { cyan: 36, green: 32, red: 31, yellow: 33 } as const;
const paint = (style: keyof typeof ANSI, text: string) => color ? `\x1b[${ANSI[style]}m${text}\x1b[0m` : text;

async function runQuiet(file: string) {
  const child = Bun.spawn(command(file), { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: {
    ...process.env,
    FORCE_COLOR: color ? "1" : "0",
    // The output is captured; installs draw one line straight on the terminal
    // that is erased when they end (core/jobs/console-progress.ts).
    ...(color ? { LOOPAR_PROGRESS: "transient", LOOPAR_PROGRESS_TTY: "/dev/tty", COLUMNS: String(process.stdout.columns || 100) } : {}),
  } });
  const chunks: string[] = [];
  const shown = new Set<number>();
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder();
    let rest = "";
    for await (const part of stream) {
      const lines = (rest + decoder.decode(part, { stream: true })).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) {
        chunks.push(line);
        // \r + clear: an install's progress line (drawn on the terminal) goes first.
        if (RESULT.test(plain(line))) { shown.add(chunks.length - 1); console.log(`${color ? "\r\x1b[2K" : ""}  ${line}`); }
      }
    }
    if (rest) chunks.push(rest);
  };
  await Promise.all([read(child.stdout), read(child.stderr)]);
  const code = (await child.exited) ?? 1;
  if (code !== 0) {
    console.log(paint("yellow", `  ── output of ${file} ──`));
    console.log(chunks.filter((_, i) => !shown.has(i)).join("\n"));
  }
  return code;
}

// One process per file: integration files each own a throwaway tenant.
// Each file is announced with its place and time: the boot logs of every
// integration file look alike, so the run must show it is moving.
const failed = [];
const started = Date.now();
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
for (const [i, file] of files.entries()) {
  console.log(paint("cyan", `\n▶ [${i + 1}/${files.length}] ${file}`));
  const t0 = Date.now();
  const code = verbose ? await runLoud(file) : await runQuiet(file);
  if (code !== 0) failed.push(file);
  console.log(paint(code === 0 ? "green" : "red", `${code === 0 ? "✓" : "✗"} [${i + 1}/${files.length}] ${file} — ${seconds(Date.now() - t0)}`));
}

console.log(paint(failed.length ? "red" : "green", `\n${files.length - failed.length}/${files.length} test files passed in ${seconds(Date.now() - started)}.`));
if (failed.length) {
  console.log(paint("red", `Failed:\n${failed.map((f) => `  ${f}`).join("\n")}`));
  process.exit(1);
}
