/**
 * Build step 1/3 — Prepare a versioned release folder.
 *
 * Generates a release tag from the current UTC timestamp, writes it to
 * `.release-tag` so the rest of the build chain can pick it up, and creates
 * `build/releases/<tag>/` ready to receive the client/server bundles. Also
 * lists the apps Tailwind scans (app/auto/tailwind-apps.css).
 *
 * Nothing in the live `dist` is touched here. Tenants in production keep
 * serving the previous release while the new one is being built.
 */
import fs from 'fs';
import { makeTag, releaseDir, writeTag, ROOT } from './lib/release.ts';
import { acquireBuildLock } from 'loopar/bin/build-lock';
import { assertAppsLoad } from 'loopar/bin/code-check';
import { writeAppsTailwindSources } from 'loopar/core/loopar/tailwind-sources';

// Before anything else: a release whose apps don't load would go live broken.
if (process.env.LOOPAR_FORCE_BUILD !== '1') {
  try { await assertAppsLoad(ROOT); } catch (err) {
    console.error(`❌ ${(err as Error).message}\n   To build anyway: bun loopar build --force`);
    process.exit(1);
  }
}

const tag = makeTag();

// One build at a time: the lock belongs to the chain (`bun run build`, our parent).
try {
  acquireBuildLock(ROOT, { pid: process.ppid, tag, initiator: process.env.BUILD_INITIATOR || null });
} catch (err) {
  console.error(`❌ ${(err as Error).message} — wait for it to finish.`);
  process.exit(1);
}
fs.mkdirSync(releaseDir(tag), { recursive: true });
writeTag(tag);
writeAppsTailwindSources(ROOT); // main.css imports it; a fresh clone has none yet

console.log(`\n📦 Preparing release ${tag}`);
console.log(`   → ${releaseDir(tag)}\n`);
