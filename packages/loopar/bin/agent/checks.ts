/**
 * What can be known of an app without an AI, and free: its types, its layer
 * and its tests. Each is one Bun command; what other apps have wrong isn't
 * this one's. Of the framework ("loopar") too: there, what breaks in an app
 * counts, since the change that broke it is made here.
 */
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { listTestFiles } from "../../core/debug/test-runner.ts";
import type { CheckResult, Problem } from "./contract.ts";

const ROOT = process.cwd();
const FRAMEWORK = "loopar";

const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

function run(args: string[], signal?: AbortSignal, timeout = 5 * 60_000): Promise<{ code: number; out: string }> {
  return new Promise((resolve, reject) => {
    const env: Record<string, string | undefined> = { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0", LOOPAR_PROGRESS: "off" };
    delete env.NODE_ENV;
    const child = spawn(process.execPath, args, { cwd: ROOT, env: env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let out = "";
    const add = (b: Buffer) => { out = (out + b).slice(-2_000_000); };
    child.stdout.on("data", add);
    child.stderr.on("data", add);
    // Its whole group: a test run starts processes of its own.
    const stop = () => { try { process.kill(-child.pid!, "SIGTERM"); } catch { /* gone */ } };
    const timer = setTimeout(() => { out += "\n(took too long: stopped)"; stop(); }, timeout);
    signal?.addEventListener("abort", stop, { once: true });
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      if (signal?.aborted) return reject(signal.reason);
      resolve({ code: code ?? 1, out: plain(out) });
    });
  });
}

/** Type errors in `bun check`'s output, in any of its shapes. */
export function typeProblems(out: string): Problem[] {
  const found: Problem[] = [];
  for (const m of out.matchAll(/<error file="([^"]+)" line="(\d+)"[^>]*code="(TS\d+)">\n([^\n]*)/g)) found.push({ file: m[1], line: Number(m[2]), text: `${m[4]} (${m[3]})` });
  for (const m of out.matchAll(/^(\S[^\n(:]*?)[(:](\d+)[,:]\d+\)?(?::| -) error (TS\d+): ([^\n]*)/gm)) found.push({ file: m[1], line: Number(m[2]), text: `${m[4]} (${m[3]})` });
  const seen = new Set<string>();
  return found.map((p) => ({ ...p, file: path.isAbsolute(p.file) ? path.relative(ROOT, p.file) : p.file }))
    .filter((p) => { const k = `${p.file}:${p.line}:${p.text}`; return !seen.has(k) && !!seen.add(k); });
}

export async function checkTypes(app: string, signal?: AbortSignal): Promise<CheckResult> {
  await run(["packages/loopar/bin/types/aliases.ts"], signal);
  const all = [];
  let broke = "";
  for (const project of ["tsconfig.server.json", "tsconfig.client.json"]) {
    const { code, out } = await run(["check", "--no-script", "--no-pretty", "--all", "-p", project], signal);
    const found = typeProblems(out);
    if (code && !found.length) broke = out.trim().slice(-400);
    all.push(...found);
  }
  if (broke && !all.length) return { name: "types", ok: false, note: "the check could not run", problems: [], output: broke };
  const seen = new Set<string>();
  const mine = all.filter((p) => (app === FRAMEWORK || p.file.startsWith(`apps/${app}/`)) && !seen.has(`${p.file}:${p.line}`) && !!seen.add(`${p.file}:${p.line}`));
  return { name: "types", ok: !mine.length, note: mine.length ? `${mine.length} error${mine.length > 1 ? "s" : ""}` : "", problems: mine };
}

export async function checkLayers(app: string, signal?: AbortSignal): Promise<CheckResult> {
  const { code, out } = await run(["bin/guard/layers.ts", ...(app === FRAMEWORK ? [] : [app])], signal);
  const problems = [...out.matchAll(/^\s*((?:apps|packages|bin|test)\/[^\s:]+):(\d+)\s*([^\n]*)/gm)].map((m) => ({ file: m[1], line: Number(m[2]), text: m[3].trim() }));
  return { name: "layers", ok: !code, note: code ? (problems.length ? `${problems.length} use${problems.length > 1 ? "s" : ""} of what it doesn't require` : "failed") : "", problems, output: code && !problems.length ? out.trim().slice(-600) : undefined };
}

/** Of the framework's tests, the ones that name what changed: all of them take minutes. */
function testsOfWhatChanged() {
  const out = Bun.spawnSync(["git", "status", "--porcelain", "-z", "--no-renames", "--untracked-files=all"], { cwd: ROOT, stderr: "ignore" }).stdout.toString();
  const changed = out.split("\0").filter((l) => l.length > 3).map((l) => l.slice(3)).filter((f) => /\.(ts|tsx|js|jsx)$/.test(f));
  const names = changed.filter((f) => !f.startsWith("test/")).map((f) => path.basename(f).replace(/(\.def)?\.\w+$/, "")).filter((n) => n !== "index");
  return listTestFiles(ROOT).filter((t) => t.app === "core").map((t) => t.file).filter((file) => {
    if (changed.includes(file)) return true;
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    return names.some((n) => text.includes(`/${n}"`) || text.includes(`/${n}.`));
  });
}

export const hasTests = (app: string) => app === FRAMEWORK || fs.existsSync(path.join(ROOT, "apps", app, "test")) && listTestFiles(ROOT).some((f) => f.app === app);

export async function checkTests(app: string, signal?: AbortSignal): Promise<CheckResult> {
  const files = app === FRAMEWORK ? testsOfWhatChanged() : [app];
  if (!files.length) return { name: "tests", ok: true, note: "no test names what changed", problems: [] };
  const { code, out } = await run(["bin/test.ts", ...files], signal, 20 * 60_000);
  const failed = [...new Set([...out.matchAll(/\(fail\) ([^\n]*?)(?: \[[\d.]+m?s\])?$/gm)].map((m) => m[1]))];
  const sum = /(\d+)\/(\d+) test files passed/.exec(out);
  const from = out.indexOf("\n── ");
  return {
    name: "tests", ok: !code, note: sum ? `${sum[1]} of ${sum[2]} files` : "",
    problems: failed.map((text) => ({ file: app === FRAMEWORK ? "test" : `apps/${app}/test`, line: 0, text })),
    output: code ? out.slice(from >= 0 ? from : -8000).slice(-12000) : undefined,
  };
}
