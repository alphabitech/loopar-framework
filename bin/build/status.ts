/**
 * Does the code on disk need a build, or is reloading the core enough?
 *
 *   bun loopar build status [--json]
 *
 * --json is what the App Manager and the TUI read.
 */
import { styleText } from 'node:util';
import { buildStatus } from 'loopar/bin/build-inputs';
import { writeAppsTailwindSources } from 'loopar/core/loopar/tailwind-sources';
import { ROOT } from './lib/release.ts';

writeAppsTailwindSources(ROOT); // an app just cloned is scanned too
const status = await buildStatus(ROOT);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(status));
} else if (status.state === 'current') {
  console.log(styleText('green', '✅ The live build matches the code: no build needed.'));
  console.log(styleText('gray', '   Server code changed? Reload the core: bun loopar restart'));
} else if (status.state === 'unknown') {
  console.log(styleText('yellow', '⚠️  Can\'t tell: no release, or one from before builds recorded what they used. Build once: bun run build'));
} else {
  const WHY = { code: 'client code', removed: 'removed from the server', libraries: 'libraries', styles: 'new or removed Tailwind classes' };
  console.log(styleText('yellow', '🔨 Needs a build (bun run build):\n'));
  for (const { app, reason, files } of status.changes) {
    console.log(`   ${styleText('bold', reason === 'styles' ? 'styles' : app)} ${styleText('gray', `· ${WHY[reason]}`)}`);
    for (const f of files.slice(0, 5)) console.log(styleText('gray', `      ${f}`));
    if (files.length > 5) console.log(styleText('gray', `      … ${files.length - 5} more`));
  }
}
