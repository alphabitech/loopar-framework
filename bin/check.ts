#!/usr/bin/env bun
/**
 * Is the code right? Three checks, all of them run even if one fails:
 *
 *   bun run check                    # the three
 *   bun run check types              # TypeScript: the server and client projects
 *   bun run check lint               # mistakes (bun lint; rules in .oxlintrc.json), with its warnings
 *   bun run check guard [app… | --all]   # layers: nobody knows the ones above (bin/guard/layers.ts)
 */
import { styleText } from "node:util";

const bun = process.execPath;
const run = (args: string[]) => Bun.spawnSync([bun, ...args], { stdio: ["inherit", "inherit", "inherit"] }).exitCode === 0;

const CHECKS: Record<string, (args: string[]) => boolean> = {
  // The import aliases first: a new component is known without editing anything.
  types: (args) => run(["packages/loopar/bin/types/aliases.ts"])
    && [run(["check", "--no-script", "-p", "tsconfig.server.json", ...args]), run(["check", "--no-script", "-p", "tsconfig.client.json", ...args])].every(Boolean),
  lint: (args) => run(["lint", "--no-script", ...args]),
  guard: (args) => run(["bin/guard/layers.ts", ...args]),
};

const [name, ...args] = process.argv.slice(2);
if (name && !CHECKS[name]) {
  console.error(`Unknown check "${name}". Use: bun run check [${Object.keys(CHECKS).join(" | ")}]`);
  process.exit(2);
}
if (name) process.exit(CHECKS[name](args) ? 0 : 1);

// All of them: only what fails (the warnings are in `check lint`).
const failed = Object.keys(CHECKS).filter((k) => {
  console.log(styleText("cyan", `\n— ${k}`));
  return !CHECKS[k](k === "lint" ? ["--quiet"] : []);
});
console.log(failed.length ? styleText("red", `\n✗ failed: ${failed.join(", ")}`) : styleText("green", "\n✓ types, lint and layers are fine"));
process.exit(failed.length ? 1 : 0);
