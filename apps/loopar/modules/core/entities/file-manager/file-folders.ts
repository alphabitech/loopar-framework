'use strict';

import fs from 'fs';
import path from 'pathe';
import { loopar } from 'loopar';

/**
 * Virtual folders of a file library.
 *
 * Files stay flat on disk (their URL is `/assets/<visibility>/<name>`, so a
 * record that references a file never breaks when the file is "moved").
 * Folders and the folder of each file live in one sidecar per storage root:
 *
 *   {tenant}/uploads/.folders.public.json
 *   apps/{app}/uploads/.folders.public.json
 *
 * It sits next to the served `public/` directory, never inside it, so it is
 * not downloadable. A file the index doesn't name (or names a folder that no
 * longer exists) is in the root.
 */

const MAX_DEPTH = 8;
const MAX_SEGMENT = 64;
const INVALID = /[\\/:*?"<>|\u0000-\u001f]/;

/** `a / b/ c` → `a/b/c`; '' is the root. Throws on names a folder can't have. */
export function normalizeFolder(input) {
  const segments = String(input ?? '')
    .split('/')
    .map((s) => s.normalize('NFKC').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  for (const segment of segments) {
    if (segment === '.' || segment === '..' || segment.startsWith('.') || INVALID.test(segment)) {
      loopar.throw(`Invalid folder name: "${segment}"`);
    }
    if (segment.length > MAX_SEGMENT) loopar.throw(`Folder names can have up to ${MAX_SEGMENT} characters`);
  }
  if (segments.length > MAX_DEPTH) loopar.throw(`Folders can be nested up to ${MAX_DEPTH} levels`);

  return segments.join('/');
}

export const parentOf = (folder = '') => (folder.includes('/') ? folder.slice(0, folder.lastIndexOf('/')) : '');
export const baseOf = (folder = '') => folder.slice(folder.lastIndexOf('/') + 1);
export const joinFolder = (parent = '', name = '') => [parent, name].filter(Boolean).join('/');

/** Is `folder` the same as `ancestor` or inside it? */
export const within = (folder = '', ancestor = '') => !ancestor || folder === ancestor || folder.startsWith(`${ancestor}/`);

export class FolderIndex {
  #file;
  declare folders: Set<string>;
  declare files: Record<string, any>;

  constructor({ app = null, visibility = 'public' }: Record<string, any> = {}) {
    const root = loopar.getAssetPath({ app, visibility });
    this.#file = path.join(path.dirname(root), `.folders.${visibility}.json`);
    this.#load();
  }

  #load() {
    try {
      const data = JSON.parse(fs.readFileSync(this.#file, 'utf8'));
      this.folders = new Set((data.folders || []).map(String));
      this.files = { ...(data.files || {}) };
    } catch {
      this.folders = new Set();
      this.files = {};
    }
  }

  async save() {
    await fs.promises.mkdir(path.dirname(this.#file), { recursive: true });
    const data = {
      version: 1,
      folders: this.all(),
      files: Object.fromEntries(Object.entries(this.files).sort(([a], [b]) => a.localeCompare(b))),
    };
    const tmp = `${this.#file}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.promises.rename(tmp, this.#file);
  }

  has(folder = '') {
    return folder === '' || this.folders.has(folder);
  }

  all() {
    return [...this.folders].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  }

  /** The folder a file is in ('' = root, also for a folder that no longer exists). */
  folderOf(name) {
    const folder = this.files[name] || '';
    return this.has(folder) ? folder : '';
  }

  /** Direct subfolders of `folder`. */
  children(folder = '') {
    return this.all().filter((f) => f !== folder && within(f, folder) && parentOf(f) === folder);
  }

  /** Creates `folder` and the folders above it. */
  create(folder) {
    if (!folder) loopar.throw('Folder name is required');
    if (this.folders.has(folder)) loopar.throw(`A folder named "${baseOf(folder)}" already exists here`);
    let current = '';
    for (const segment of folder.split('/')) {
      current = joinFolder(current, segment);
      this.folders.add(current);
    }
  }

  /** Renames or moves `from` (with everything inside it) to `to`. */
  rename(from, to) {
    if (!from || !this.folders.has(from)) loopar.throw('Folder not found');
    if (!to) loopar.throw('Folder name is required');
    if (from === to) return;
    if (within(to, from)) loopar.throw('A folder cannot be moved into itself');
    if (this.folders.has(to)) loopar.throw(`A folder named "${baseOf(to)}" already exists there`);

    const swap = (f) => (within(f, from) ? to + f.slice(from.length) : f);
    this.folders = new Set([...this.folders].map(swap));
    for (const [name, folder] of Object.entries(this.files)) this.files[name] = swap(folder);
    // The folders above the new place.
    let current = '';
    for (const segment of parentOf(to).split('/').filter(Boolean)) {
      current = joinFolder(current, segment);
      this.folders.add(current);
    }
  }

  /** Removes an empty folder. `names`: the files that exist in this root. */
  remove(folder, names = []) {
    if (!folder || !this.folders.has(folder)) loopar.throw('Folder not found');
    if (this.children(folder).length || names.some((name) => within(this.folderOf(name), folder))) {
      loopar.throw(`The folder "${baseOf(folder)}" is not empty`);
    }
    this.folders.delete(folder);
    for (const [name, f] of Object.entries(this.files)) if (f === folder) delete this.files[name];
  }

  /** Puts a file in `folder` ('' = root). */
  assign(name, folder = '') {
    if (!this.has(folder)) loopar.throw('Folder not found');
    if (folder) this.files[name] = folder;
    else delete this.files[name];
  }

  forget(name) {
    delete this.files[name];
  }
}
