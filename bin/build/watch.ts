/**
 * Warm watcher → build/staging/  (config-driven).
 *
 *   bun loopar build watch                  (under the supervisor: autorestart + bun loopar logs build-watch)
 *   node bin/build/watch.ts     (foreground, Ctrl+C to stop)
 *
 * Sets WATCH=1 and lets vite.config.ts do the rest (watch on, outDir =
 * build/staging/, compression off). Keeps a warm graph so source edits rebuild
 * incrementally and fast, without touching the live `dist`. Deploy a snapshot:
 *
 *   node bin/build/activate-staging.ts   (or: bun loopar build activate)
 *
 * NOTE: Rolldown's watcher is experimental — measure the incremental rebuild
 * time before relying on it.
 */
import { build } from 'vite';
import { writeAppsTailwindSources } from 'loopar/core/loopar/tailwind-sources';
import { ROOT } from './lib/release.ts';

process.env.WATCH = '1';
process.env.NODE_ENV = 'production';

async function startWatcher(target?) {
  process.env.BUILD_TARGET = target;
  const watcher: any = await build({}); // vite.config.ts handles watch/outDir/no-compression
  if (watcher && typeof watcher.on === 'function') {
    watcher.on('event', (e) => {
      if (e.code === 'BUNDLE_END') {
        console.log(`✅ [${target}] rebuilt${e.duration != null ? ` in ${e.duration}ms` : ''}`);
      } else if (e.code === 'ERROR') {
        console.error(`❌ [${target}] ${e.error?.message || e.error}`);
      }
    });
  }
}

writeAppsTailwindSources(ROOT); // main.css imports it; a fresh clone has none yet
console.log('🏗  Initial full build → build/staging/ …');
await startWatcher('client');
await startWatcher('server');
console.log('\n👀 Watching source — edits rebuild incrementally to build/staging/.');
console.log('   Deploy a snapshot with:  bun loopar build activate\n');
