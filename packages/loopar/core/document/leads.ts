'use strict';

import path from 'path';
import { pathToFileURL } from 'node:url';
import { loopar } from '../loopar.ts';
import { shouldServeProduction } from '../server/runtime-mode.ts';
import { findSource } from '../source-files.ts';

/*
 * Leads: a message of the website's contact form (Contact Message) turned
 * into a record of an app's pipeline. An installed app opts in by shipping
 * `apps/<app>/leads.ts`:
 *
 *   export default {
 *     label: "Opportunity",                       // "Convert to Opportunity"
 *     async convert(message) {                    // the Contact Message document
 *       return { document: "Opportunity", name };  // what to open
 *     },
 *   };
 *
 * The message keeps what it became (`converted_document` / `converted_name`)
 * and is marked Converted; a message converts once.
 */

// apps/<app>/leads.ts or .js
const APP_FILE = 'leads';
const MESSAGE = 'Contact Message';

const loaded = new Map(); // app -> Promise<provider | null>

function loadProvider(app) {
  // Production keeps the module; development re-imports so edits show up.
  const dev = !shouldServeProduction();
  if (loaded.has(app) && !dev) return loaded.get(app);
  const file = findSource(path.join(loopar.pathRoot, 'apps', app, APP_FILE));
  const promise = !file
    ? Promise.resolve(null)
    : import(`${pathToFileURL(file).href}${dev ? `?t=${Date.now()}` : ''}`)
        .then((mod) => {
          const provider = mod.default ?? mod;
          return typeof provider?.convert === 'function' ? provider : null;
        })
        .catch((e) => {
          console.warn(`[leads] ${app}/${APP_FILE}: ${e?.message || e}`);
          return null;
        });
  loaded.set(app, promise);
  return promise;
}

/** [{ app, label }]: the installed apps a message can be converted with. */
export async function leadTargets() {
  const out = [];
  for (const app of Object.keys(loopar.installedApps || {}).sort()) {
    const provider = await loadProvider(app);
    if (provider) out.push({ app, label: String(provider.label || app) });
  }
  return out;
}

/** Converts the Contact Message `name` with the app `app` (the only one when not given). → { document, name }. */
export async function convertMessage(name, app = null) {
  const message = await loopar.getDocument(MESSAGE, name, null, { ifNotFound: null });
  if (!message) loopar.throw({ code: 404, message: `${MESSAGE} ${name} not found.` });
  if (message.converted_name) loopar.throw(`This message was already converted (${message.converted_document} ${message.converted_name}).`);
  if (message.status === 'Spam') loopar.throw('A message marked as spam is not converted.');

  const targets = await leadTargets();
  const target = app ? targets.find((t) => t.app === app) : targets.length === 1 ? targets[0] : null;
  if (!target) loopar.throw(targets.length ? 'Choose what to convert the message to.' : 'No installed app takes leads from messages.');

  const provider = await loadProvider(target.app);
  let made;
  await loopar.db.withTransaction(async () => {
    made = await provider.convert(message);
    if (!made?.document || !made?.name) loopar.throw(`${target.app}/${APP_FILE} did not say what it made.`);
    await loopar.db.qx()(MESSAGE).where({ name: message.name }).update({
      status: 'Converted', converted_document: made.document, converted_name: made.name,
    });
  });
  return { document: made.document, name: made.name };
}
