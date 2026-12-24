/**
 * Writes what each build used next to its bundles, so `bun loopar build status`
 * can tell whether the code on disk needs another one
 * (packages/loopar/bin/build-inputs.ts).
 */
import path from 'path';
import { collectInputs, writeInputs, type BuildTarget } from '../loopar/bin/build-inputs.ts';

export function buildInputs(target: BuildTarget) {
  let root = process.cwd();
  let outDir = '';
  return {
    name: 'loopar:build-inputs',
    apply: 'build' as const,
    configResolved(config: any) {
      root = config.root || root;
      outDir = path.resolve(root, config.build.outDir);
    },
    async generateBundle(this: any) {
      writeInputs(path.dirname(outDir), target, await collectInputs(root, target, this.getModuleIds()));
    },
  };
}
