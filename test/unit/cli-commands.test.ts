import { test, expect } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";

// The commands people are told to run exist: `bun loopar …` (bin/cli) and the
// scripts of package.json. A renamed one leaves no message pointing at the old.
const root = path.join(import.meta.dir, "../..");
const scripts: Record<string, string> = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).scripts;
const cli = (...args: string[]) => {
  const p = Bun.spawnSync([process.execPath, "bin/cli/index.js", ...args], { cwd: root });
  return { code: p.exitCode, out: stripVTControlCharacters(`${p.stdout}${p.stderr}`) };
};

const help = cli().out;
/** Every command of the help, by its first word ("prod | dev" are two). */
const commands = new Set(help.split("\n").filter((l) => /^ {2}\S/.test(l))
  .flatMap((l) => { const [one, bar, two] = l.trim().split(/\s+/); return bar === "|" ? [one, two] : [one]; }));

function* sources(dir: string): Generator<string> {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const file = path.join(dir, e.name);
    if (["node_modules", "uploads"].includes(e.name)) continue;
    if (e.isDirectory()) yield* sources(file);
    else if (/\.(ts|tsx|js|md|yml)$/.test(e.name)) yield file;
  }
}

test("the help lists the commands, and an unknown one fails", () => {
  for (const c of ["serve", "prod", "dev", "stop", "supervisor", "tenant", "backup", "user", "certs", "build", "generate"]) expect([...commands]).toContain(c);
  expect(cli("nope").code).toBe(1);
  for (const group of ["user", "generate"]) expect(cli(group)).toMatchObject({ code: 1, out: expect.stringContaining(`Usage: bun loopar ${group}`) });
});

test("every command mentioned in the repo exists", () => {
  const files = ["README.md", "CLAUDE.md", ...["bin", "packages", "apps/loopar", "test", ".github", ".claude"].flatMap((d) => (fs.existsSync(path.join(root, d)) ? [...sources(d)] : []))];
  const wrong: string[] = [];
  for (const file of files) {
    if (/(cli-commands|tui-keys)\.test\.ts$/.test(file)) continue; // this one; and typed text used as sample keys
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const m of text.matchAll(/\bbun loopar ([a-z][\w-]*)/g)) if (!commands.has(m[1])) wrong.push(`${file}: ${m[0]}`);
    for (const m of text.matchAll(/\bbun run ([a-z][\w-]*(?::[\w-]+)?)(?![\w./-])/g)) if (!scripts[m[1]]) wrong.push(`${file}: ${m[0]}`);
  }
  expect(wrong).toEqual([]);
});
