/**
 * Enforces `engines.bun` from packages/loopar/package.json. Runs at
 * preinstall, in the CLI and when the core boots: Loopar runs on Bun only
 * (its SQLite, password hashing and process supervisor come from Bun).
 */
import pkg from '../package.json' with { type: 'json' };

const required = pkg.engines.bun;
const found = globalThis.Bun?.version;

if (!found || !Bun.semver.satisfies(found, required)) {
  console.error(
    `\nLoopar requires Bun ${required} — found ${found ? `Bun ${found}` : `Node ${process.version}`}.\n` +
    `Install or update Bun (https://bun.sh):\n` +
    `  curl -fsSL https://bun.sh/install | bash\n` +
    `Then run Loopar with bun, e.g.  bun install  ·  bun run start\n` +
    `Or let the \`loopar\` command bring and use the one it needs:  loopar bun install  ·  loopar\n`
  );
  process.exit(1);
}
