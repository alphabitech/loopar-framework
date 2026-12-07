'use strict';

import path from 'path';
import { pathToFileURL } from 'node:url';
import { loopar } from '../loopar.js';
import { shouldServeProduction } from '../server/runtime-mode.ts';
import { findSource } from '../source-files.js';

/*
 * App badges of the desk launcher: a count on an app's tile that says what
 * needs the user today ("3 overdue invoices"). An installed app opts in by
 * shipping `apps/<app>/badges.js`:
 *
 *   export default async function badge({ user }) {
 *     return { count: 3, label: "3 overdue invoices" };   // or null for none
 *   }
 *
 * Asked only for the apps the user can see, when the launcher opens. A slow
 * or failing provider is dropped (no badge), never blocks the others.
 */

// apps/<app>/badges.ts or .js
const APP_FILE = 'badges';
const TIMEOUT_MS = 1500;
const MAX_LABEL = 120;

const loaded = new Map(); // app -> Promise<fn | null>

function loadProvider(app) {
  // Production keeps the module; development re-imports so edits show up.
  const dev = !shouldServeProduction();
  if (loaded.has(app) && !dev) return loaded.get(app);
  const file = findSource(path.join(loopar.pathRoot, 'apps', app, APP_FILE));
  const promise = !file
    ? Promise.resolve(null)
    : import(`${pathToFileURL(file).href}${dev ? `?t=${Date.now()}` : ''}`)
        .then((mod) => {
          const fn = mod.default?.badge ?? mod.badge ?? mod.default;
          return typeof fn === 'function' ? fn : null;
        })
        .catch((e) => {
          console.warn(`[badges] ${app}/${APP_FILE}: ${e?.message || e}`);
          return null;
        });
  loaded.set(app, promise);
  return promise;
}

const withTimeout = (promise) => Promise.race([
  promise,
  new Promise((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS)),
]);

function normalize(value) {
  if (value == null) return null;
  const raw = typeof value === 'number' ? { count: value } : value;
  const count = Math.max(0, Math.floor(Number(raw?.count) || 0));
  if (!count) return null;
  return { count, label: String(raw.label || '').slice(0, MAX_LABEL) || null };
}

/** `{ [app]: { count, label } }` for the given apps (names) that report something. */
export async function deskBadges(apps, user = loopar.auth.user()) {
  const installed = new Set(Object.keys(loopar.installedApps || {}));
  const entries = await Promise.all((apps || []).filter((app) => installed.has(app)).map(async (app) => {
    const provider = await loadProvider(app);
    if (!provider) return null;
    try {
      const badge = normalize(await withTimeout(Promise.resolve(provider({ user }))));
      return badge ? [app, badge] : null;
    } catch (e) {
      console.warn(`[badges] ${app}/${APP_FILE} failed:`, e?.message || e);
      return null;
    }
  }));
  return Object.fromEntries(entries.filter(Boolean));
}
