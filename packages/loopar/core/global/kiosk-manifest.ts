'use strict';

import { loopar, fileManager } from 'loopar';

const escapeAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Name a kiosk page installs as: the page's name (people can rename it while installing). */
const appName = (page) => String(page || loopar.webApp?.name || 'Kiosk').trim().slice(0, 45);

const iconOf = (webApp) => fileManager.getMappedFiles(webApp?.logo_mini)[0]?.src || null;

/** Where shared files are posted: the service worker keeps them on the phone and opens the page. */
export const SHARE_PREFIX = '/kiosk/__share__/';
/** The kiosk service worker (receives shares); its scope is the whole kiosk. */
export const KIOSK_SW_PATH = '/kiosk/share-sw.js';

/** The kiosk link of a page in the request's website menu (`station` for `/kiosk/station`), or null. */
export function kioskLinkOf(page) {
  const item = (loopar.webApp?.menu_items || []).find((m) => m?.page === page);
  return item?.link ? String(item.link).replace(/^\/+|\/+$/g, '') : null;
}

/** The file types a kiosk page receives from the phone's Share menu (Page Builder `share_accept`), or null. */
export function shareAcceptOf(page) {
  const accept = page ? loopar.getRef(page)?.__SHARE__ : null;
  return Array.isArray(accept) && accept.length ? accept : null;
}

/**
 * Web app manifest of a kiosk page, so a phone or tablet can install it as an
 * app (home screen icon, full screen). No `start_url`: browsers then start at
 * the page it was installed from (`/kiosk/station`, a personal `/kiosk/clock?…`).
 *
 * A page that receives shares (`share_accept`) gets a `share_target`: once
 * installed it is offered in the phone's Share menu (Android / Chrome). The
 * shared files are posted to /kiosk/__share__/<link>, kept on the phone by
 * the kiosk service worker and handed to the page (client: takeShare()).
 */
export function kioskManifest(page) {
  const icon = iconOf(loopar.webApp);
  const name = appName(page);
  const accept = shareAcceptOf(page);
  const link = accept ? kioskLinkOf(page) : null;
  return {
    name,
    short_name: name,
    display: 'standalone',
    scope: '/kiosk/',
    background_color: '#ffffff',
    icons: icon ? [{ src: icon, sizes: 'any', type: icon.endsWith('.svg') ? 'image/svg+xml' : 'image/png', purpose: 'any' }] : [],
    ...(link ? {
      id: `/kiosk/${link}`,
      start_url: `/kiosk/${link}`,
      share_target: {
        action: `${SHARE_PREFIX}${link}`,
        method: 'POST',
        enctype: 'multipart/form-data',
        params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'files', accept }] },
      },
    } : {}),
  };
}

/**
 * The kiosk service worker. It only handles the share posts: keeps the files
 * in IndexedDB (database `loopar-kiosk-share`, store `shares`, key = share id)
 * and opens the page with `?share=<id>`. Everything else goes to the network.
 */
export const KIOSK_SHARE_SW = `'use strict';
const DB = 'loopar-kiosk-share', STORE = 'shares', PREFIX = '${SHARE_PREFIX}';
const open = () => new Promise((resolve, reject) => {
  const req = indexedDB.open(DB, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE);
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const put = async (key, value) => {
  const db = await open();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
};
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || !url.pathname.startsWith(PREFIX)) return;
  event.respondWith((async () => {
    const link = url.pathname.slice(PREFIX.length).replace(/[^A-Za-z0-9_/-]/g, '');
    const form = await event.request.formData();
    const files = form.getAll('files').filter((f) => f && typeof f !== 'string');
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    await put(id, { files, title: form.get('title') || '', text: form.get('text') || '', url: form.get('url') || '', at: Date.now() });
    return Response.redirect('/kiosk/' + link + '?share=' + id, 303);
  })());
});
`;

/** <head> tags of a kiosk page: its manifest, plus the iOS equivalents (and the share service worker when it receives shares). */
export function kioskHeadTags(page) {
  const name = escapeAttr(appName(page));
  const icon = iconOf(loopar.webApp);
  return [
    `<link rel="manifest" href="/assets/public/kiosk.webmanifest?page=${encodeURIComponent(page || '')}"/>`,
    `<meta name="mobile-web-app-capable" content="yes"/>`,
    `<meta name="apple-mobile-web-app-capable" content="yes"/>`,
    `<meta name="apple-mobile-web-app-title" content="${name}"/>`,
    icon && !icon.endsWith('.svg') ? `<link rel="apple-touch-icon" href="${escapeAttr(icon)}"/>` : '',
    shareAcceptOf(page) ? `<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('${KIOSK_SW_PATH}',{scope:'/kiosk/'}).catch(function(){});</script>` : '',
  ].join('');
}
