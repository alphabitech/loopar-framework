import { test, expect, afterAll } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// A server with Node, whose supervisor came from systemd: `bun` isn't in its
// PATH, and a build started from the TUI ended in "bun: command not found".
// (Without Node, Bun puts itself in the PATH of the scripts.)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "loopar-test-bun-path-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const from = (args: string[], PATH: string) => Bun.spawnSync([process.execPath, ...args], { cwd: dir, env: { HOME: dir, PATH } });
const bare = path.join(dir, "empty");

test("a task's script finds bun by its name without it in the PATH", () => {
  const sh = Bun.which("sh")!;
  fs.mkdirSync(bare);
  fs.symlinkSync(sh, path.join(bare, "sh"));
  fs.writeFileSync(path.join(bare, "node"), "#!/bin/sh\necho v24.0.0\n", { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts: { build: "bun say.ts && bun say.ts" } }));
  fs.writeFileSync(path.join(dir, "say.ts"), "console.log('ran with ' + process.execPath)");
  const { stdout, exitCode } = from([path.join(import.meta.dir, "../../bin/task.ts"), "run", "build"], bare);
  expect(stdout.toString().split(`ran with ${process.execPath}`)).toHaveLength(3);
  expect(exitCode).toBe(0);
});

test("the PATH stays as it was when that bun is the first one", () => {
  const code = `await import(${JSON.stringify(path.join(import.meta.dir, "../../packages/loopar/bin/bun-path.ts"))}); console.log(process.env.PATH)`;
  const own = path.dirname(process.execPath);
  expect(from(["-e", code], `${own}:/usr/bin`).stdout.toString().trim()).toBe(`${own}:/usr/bin`);
  expect(from(["-e", code], bare).stdout.toString().trim()).toBe(`${own}:${bare}`);
});
