/**
 * Do the apps load with the framework on disk? (packages/loopar/bin/code-check.ts)
 *
 *   bun loopar verify          exit 1 when an installed app doesn't
 *   … --json                   what the App Manager reads
 */
import { styleText } from 'node:util';
import { checkAppsCode, describeProblems } from 'loopar/bin/code-check';

const check = await checkAppsCode(process.cwd());

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(check));
} else {
  if (check.problems.length) {
    console.error(styleText('red', '❌ Installed apps that don\'t work with the code on disk:\n'));
    for (const line of describeProblems(check.problems)) console.error(`   ${line}`);
    console.error(styleText('gray', '\n   Bring the matching version of those apps (or go back to the previous framework).'));
  } else console.log(styleText('green', '✅ Every installed app loads with the code on disk.'));
  if (check.unused.length) {
    console.log(styleText('yellow', '\n⚠️  In apps no site has installed:'));
    for (const line of describeProblems(check.unused)) console.log(styleText('gray', `   ${line}`));
  }
}
// The modules may leave timers or connections open.
process.exit(check.problems.length ? 1 : 0);
