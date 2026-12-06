#!/usr/bin/env node
/**
 * Console test runner: the framework's tests (test/) and each app's
 * (apps/<app>/test/), with node's own reporter.
 *
 *   yarn test                    # everything
 *   yarn test core               # the framework only (test/)
 *   yarn test erp gym            # those apps only
 *   yarn test erp --unit         # a suite of an owner (--unit | --integration)
 *   yarn test -- --test-name-pattern=invoice   # anything after `--` goes to node --test
 *
 * Same file discovery as the TUI and the Debugger
 * (packages/loopar/core/debug/test-runner.js).
 */
import { spawn } from "node:child_process";
import { listTestFiles, selectTestFiles } from "loopar/core/debug/test-runner.js";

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

const child = spawn(process.execPath, ["--test", "--test-force-exit", ...passThrough, ...files], { cwd: root, stdio: "inherit" });
child.on("close", (code) => process.exit(code ?? 1));
