/**
 * preinstall hook — remove other package managers' lockfiles and settings so
 * Bun (bun.lock) is the only one.
 *
 * Lifecycle scripts run with cwd = project root, so paths are resolved from
 * there.
 */
import { rm } from 'fs/promises';
import path from 'pathe';

const ROOT = process.cwd();
const FOREIGN = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', '.yarnrc.yml', '.pnp.cjs', '.pnp.loader.mjs'];

try {
  for (const file of FOREIGN) await rm(path.join(ROOT, file), { force: true });
} catch (error) {
  console.error('An error occurred while installer clean:', error);
}
