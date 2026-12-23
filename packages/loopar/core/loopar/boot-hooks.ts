import path from 'pathe';
import { pathToFileURL } from 'node:url';
import { shouldRunJobs } from '../config/core-config.ts';
import { findSource } from '../source-files.ts';

/*
 * What an app does when its tenant starts: pick up work a stopped server left
 * half done, for instance. An installed app opts in by shipping
 * `apps/<app>/boot.ts`:
 *
 *   export default async function boot() { … }
 *
 * It runs inside the tenant once its environment is ready, in one core only
 * (the one that runs jobs), once per start; one that fails is tried again the
 * next time the environment is built. It never stops the tenant from starting.
 */

// apps/<app>/boot.ts or .js
const APP_FILE = 'boot';

/** `done`: the apps whose hook already ran in this tenant instance. */
export async function runBootHooks({ apps, pathRoot, done }: { apps: string[]; pathRoot: string; done: Set<string> }) {
  if (!shouldRunJobs()) return;
  for (const app of apps) {
    if (done.has(app)) continue;
    const file = findSource(path.join(pathRoot, 'apps', app, APP_FILE));
    if (!file) continue;
    try {
      const { default: boot } = await import(pathToFileURL(file).href);
      if (typeof boot === 'function') await boot();
      done.add(app);
    } catch (e) {
      console.warn(`[boot] ${app}/${APP_FILE}: ${(e as Error)?.message || e}`);
    }
  }
}
