'use strict';

/*
 * Files shared to an installed kiosk page from the phone's Share menu
 * (core/global/kiosk-manifest.ts). The kiosk service worker keeps them in
 * IndexedDB and opens the page with `?share=<id>`; the page takes them once:
 *
 *   const share = await takeShare(new URLSearchParams(location.search).get('share'));
 *   // → { files: File[], title, text, url } | null
 *
 * `?share=missed`: the share reached the server before the service worker was
 * installed; the files are lost (the page asks for them again).
 */

const DB = 'loopar-kiosk-share';
const STORE = 'shares';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** The shared files of `id` (removed once taken), or null. */
export async function takeShare(id?: string | null): Promise<{ files: File[]; title: string; text: string; url: string } | null> {
  if (!id || id === 'missed' || typeof indexedDB === 'undefined') return null;
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const req = store.get(id);
      req.onsuccess = () => {
        const value = req.result || null;
        if (value) store.delete(id);
        resolve(value ? { files: value.files || [], title: value.title || '', text: value.text || '', url: value.url || '' } : null);
      };
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

/** Whether a share was posted before the page could keep it (`?share=missed`). */
export const shareMissed = (id?: string | null) => id === 'missed';
