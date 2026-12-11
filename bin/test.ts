#!/usr/bin/env bun
/**
 * Console test runner: the framework's tests (test/) and each app's
 * (apps/<app>/test/), one `bun test` process per file.
 *
 *   bun run test                    # everything
 *   bun run test core               # the framework only (test/)
 *   bun run test erp gym            # those apps only
 *   bun run test erp --unit         # a suite of an owner (--unit | --integration)
 *   bun run test -- -t invoice      # anything after `--` goes to bun test
 *
 * Same file discovery as the TUI and the Debugger
 * (packages/loopar/core/debug/test-runner.ts).
 */
import { spawn } from "node:child_process";
import { listTestFiles, selectTestFiles, TEST_TIMEOUT_MS } from "loopar/core/debug/test-runner";

const argv = process.argv.slice(2);
const sep = argv.indexOf("--");
const own = sep >= 0 ? argv.slice(0, sep) : argv;
const passThrough = sep >= 0 ? argv.slice(sep + 1) : [];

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

// One process per file: integration files each own a throwaway tenant.
const failed = [];
for (const file of files) {
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, ["test", `--timeout=${TEST_TIMEOUT_MS}`, ...passThrough, `./${file}`], { cwd: root, stdio: "inherit" });
    child.on("close", (c) => resolve(c ?? 1));
  });
  if (code !== 0) failed.push(file);
}

console.log(`\n${files.length - failed.length}/${files.length} test files passed.`);
if (failed.length) {
  console.log(`Failed:\n${failed.map((f) => `  ${f}`).join("\n")}`);
  process.exit(1);
}
