
'use strict';

import { BaseDocument, loopar, getRequest, PermissionManager, SCOPE, sourceLockEnabled, optimizeImage, PREVIEW_TRANSFORM } from 'loopar';
import { reserveStorage, freeStorage, storageUsage } from 'loopar/core/auth/tenant-limits';
import { mimeOfPath } from 'loopar/core/server/http/mime';
import fs from "fs";
import path from 'pathe';
import crypto from 'crypto';
import { FolderIndex, normalizeFolder, baseOf, joinFolder, parentOf, within } from './file-folders.ts';
import type definition from './file-manager.def.ts';

const PAGE_SIZE = 60;
const SORTS = new Set(['name', 'size', 'date']);
const byName = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });

export default interface FileManager extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], FileManager> {} }

export default class FileManager extends BaseDocument {
  declare created_at?: Date | string;
  #reqUploadFile = null;
  #remoteImport = null;
  #route = null;
  #owner = null;
  #folder = '';
  constructor(props) {
    super(props);
  }

  get reqUploadFile() {
    return this.#reqUploadFile;
  }

  /**
   * The record a private file belongs to: `{ entity, name, field }`. Written
   * to the file's sidecar; only users who may view that record can download
   * the file (see the private asset handler in the router middleware).
   */
  set owner(owner) {
    this.#owner = owner?.entity ? { entity: owner.entity, name: owner.name ?? null, field: owner.field ?? null } : null;
  }

  get owner() {
    return this.#owner;
  }

  /** Virtual folder the file is uploaded into (see file-folders.ts). */
  set folder(folder) {
    this.#folder = normalizeFolder(folder);
  }

  get folder() {
    return this.#folder;
  }

  get isPrivate() {
    return this.visible === 'private';
  }

  get remoteImport() {
    return this.#remoteImport;
  }

  /**
   * "Web"-origin counterpart of `reqUploadFile`: takes a URL instead of
   * an upload buffer. `name` must match the doc reference so the post-save
   * patcher can rewrite it (derived from the URL if missing). `mode`:
   * "reference" (record the URL as-is) or "download" (fetch bytes via the
   * active driver).
   */
  set remoteImport(value: Record<string, any>) {
    const { url, name, mode } = value ?? {};
    if (!url) {
      this.#remoteImport = null;
      return;
    }

    let derivedName = name;
    if (!derivedName) {
      try {
        const u = new URL(url);
        const last = u.pathname.split('/').filter(Boolean).pop();
        derivedName = last ? decodeURIComponent(last) : `import_${Date.now()}`;
      } catch {
        derivedName = `import_${Date.now()}`;
      }
    }
    derivedName = this.normalizeFileName(derivedName);

    this.route = derivedName;
    if (this.__IS_NEW__) {
      this.name = derivedName;
      this.created_at = new Date();
    }
    this.extention = (derivedName.split('.').pop() || '').toLowerCase();

    this.#remoteImport = { url, derivedName, mode: mode || 'reference' };
  }

  normalizeFileName(name = '') {
    if (typeof name !== 'string') return '';

    let normalized = name;

    // Repair mojibake with a single latin1 -> utf8 decode.
    if (/[\u0080-\u009f]/.test(normalized)) {
      normalized = Buffer.from(normalized, 'latin1').toString('utf8');
    }

    return normalized
      .normalize('NFKC')
      .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  set reqUploadFile(file) {
    if (file?.originalname) {
      // Multer can provide latin1-encoded names for utf-8 filenames.
      file.originalname = this.normalizeFileName(Buffer.from(file.originalname, 'latin1').toString('utf8'));
    }

    this.size = file.size;
    this.type = this.getFileType(file);
    this.extention = file.originalname.split('.').pop();
    this.route = file.originalname || '';

    if (this.__IS_NEW__) {
      this.name = file.originalname;
      this.created_at = new Date();
    }

    this.#reqUploadFile = file;
  }

  getFileType(file) {
    file ??= this.reqUploadFile;
    if(!file) return 'file';

    return mimeOfPath(String(file.originalname || file.name).toLowerCase()).split('/')[0];
  }

  get pathBase() {
    if (this.app && this.app.length > 0) {
      return loopar.makePath(loopar.pathRoot, 'apps', this.app, 'uploads', this.visible || "public");
    } else {
      return loopar.makePath(loopar.tenantPath, 'uploads', this.visible || "public");
    }
  }

  getStatFile() {
    const pathBase = this.pathBase;
    const filePath = path.join(pathBase, this.name);
    try {
      return fs.statSync(filePath);
    } catch (e) {
      return null;
    }
  }

  getFile() {
    const pathBase = this.pathBase;
    const filePath = path.join(pathBase, this.name);
    try {
      return fs.readFileSync(filePath);
    } catch (e) {
      return null;
    }
  }

  metaFile() {
    return loopar.utils.isJSON(this.file_ref) ? JSON.parse(this.file_ref)[0] : {};
  }

  get thumbnailPath() {
    return loopar.makePath(this.pathBase, "thumbnails");
  }

  get filePath() {
    return loopar.makePath(this.pathBase, this.name);
  }

  get route() {
    return this.#route ?? this.metaFile().src ?? '';
  }

  set route(route) {
    this.#route = route;
  }

  get isLocal() {
    return typeof this.route === 'string' && this.route.startsWith('/');
  }

  get isRemote() {
    return !this.isLocal;
  }

  async save() {
    const file = this.reqUploadFile;
    const remote = this.#remoteImport;

    // Filesystem-only entity: nothing to persist without a binary or a
    // remote import.
    if (!file && !remote) {
      return this;
    }

    let uploadName;
    if (file) {
      uploadName = this.normalizeFileName(
        Buffer.from(file.originalname || file.name || '', 'latin1').toString('utf8')
      );
      if (!uploadName) uploadName = this.name;
      this.#reqUploadFile.originalname = uploadName;
    } else {
      uploadName = remote.derivedName || this.name;
    }

    // Private files get an unguessable, unique stored name: two people
    // sending "resume.pdf" must never share (or reuse) one file.
    if (this.isPrivate) {
      if (remote) loopar.throw('Private files can only be uploaded, not imported from a URL.');
      uploadName = `${crypto.randomBytes(12).toString('hex')}-${uploadName}`;
      this.#reqUploadFile.originalname = uploadName;
      this.name = uploadName;
    }

    // Who uploads it: the file is theirs (`uploaded_by` in the mirror). A
    // user whose files are scoped 'own' lists and opens only those.
    const uploader = loopar.auth.user() || null;

    // Collision check: same name + same app = reuse the existing asset
    // (mirrors are per-app because `getAssetPath` is app-scoped). If the
    // mirror exists, rehydrate from it and return before any driver call;
    // re-uploads under the same name are a no-op (content-based
    // replacement is a future task). Only the same uploader's file is
    // reused: somebody else's "photo.jpg" goes through the driver, which
    // keeps it apart unless the bytes are the same.
    const existing = this.isPrivate ? null : this.#readMirror(uploadName);
    if (existing && (existing.uploaded_by ?? null) === uploader) {
      this.name = uploadName;
      this.__DOCUMENT_NAME__ = uploadName;
      this.size = existing.size;
      this.type = existing.type;
      this.extention = existing.extention || (uploadName.split('.').pop() || '').toLowerCase();
      this.storage_driver = existing.storage_driver;
      this.external_id = existing.external_id;
      this.external_url = existing.external_url;
      this.file_ref = JSON.stringify([{
        name: uploadName,
        type: existing.type,
        size: existing.size,
        ...this.#referenceUrls(existing.storage_driver, existing),
      }]);
      this.route = uploadName;
      await this.#placeInFolder();
      return this;
    }

    // Persist — three paths, same result shape: binary upload → driver
    // `.upload()`, download import → driver `.importFromUrl()`, reference
    // import → no driver (just record the URL, tagged
    // `storage_driver = "reference"`).
    const isReference = !!remote && remote.mode === 'reference';

    let result;
    let driverName;
    if (isReference) {
      driverName = 'reference';
      result = {
        externalId: remote.url,
        src: remote.url,
        bytes: null,
        storedName: uploadName,
      };
    } else {
      // Private files stay on this server's disk: a CDN driver would hand
      // out a public URL, and the private handler checks access per request.
      const driver = this.isPrivate ? loopar.storage.for('local') : loopar.storage.active;
      driverName = driver.name;
      // Upright, without metadata (GPS) and within size — whatever the driver.
      if (file) file.buffer = await optimizeImage(file.buffer, uploadName);
      // The plan's space (limits.storage_gb). A URL's size is known only once
      // it is stored: it is taken back out when it doesn't fit.
      const release = await reserveStorage(file ? file.buffer.length : 0, driver.name);
      try {
        result = file
          ? await driver.upload({
              buffer: file.buffer,
              originalName: uploadName,
              app: this.app,
              visibility: this.visible || 'public',
              contentType: file.mimetype || mimeOfPath(uploadName),
            })
          : await driver.importFromUrl({
              url: remote.url,
              app: this.app,
              visibility: this.visible || 'public',
            });
      } catch (error) {
        release();
        throw error;
      }
      if (remote) {
        await reserveStorage(Number(result.bytes) || 0, driver.name).catch(async (error) => {
          await driver.delete({ externalId: result.externalId, storedName: result.storedName, app: this.app, visibility: this.visible || 'public' });
          throw error;
        });
      }
    }

    // LocalDriver may rename on content collision; other drivers keep the name.
    if (result.storedName !== uploadName) {
      uploadName = result.storedName;
      this.name = uploadName;
      this.__DOCUMENT_NAME__ = uploadName;
    }

    // Record metadata on the document.
    this.size = result.bytes;
    this.extention = (uploadName.split('.').pop() || '').toLowerCase();
    this.type = this.getFileType({ originalname: uploadName });
    this.storage_driver = driverName;
    this.external_id = result.externalId || null;
    // external_url: absolute URL for assets outside our /assets; null for local.
    this.external_url = (driverName === 'local') ? null : result.src;
    // previewSrc: computed by the driver; a referenced external URL can't
    // be transformed, so it previews as itself.
    const previewSrc = isReference
      ? result.src
      : loopar.storage.for(driverName).deliveryUrl({
          src: result.src,
          externalId: result.externalId,
          transform: PREVIEW_TRANSFORM,
        });

    this.file_ref = JSON.stringify([{
      name: uploadName,
      type: this.type,
      size: result.bytes,
      ...this.#referenceUrls(driverName, { src: result.src, previewSrc }),
    }]);
    this.route = uploadName;

    // No DB write — the mirror sidecar is the asset's source of truth.
    this.uploaded_by = uploader;
    await this.#writeMirror({ src: result.src, previewSrc, bytes: result.bytes });
    await this.#placeInFolder();
    return this;
  }

  /**
   * The URLs a record keeps for this file (`file_ref`). A storage whose links
   * expire (a private S3 bucket: presigned for 7 days) is referenced by the
   * file's stable `/assets/...` path instead: the asset middleware redirects
   * it to a link the storage mints at that moment.
   */
  #referenceUrls(driverName, { src, previewSrc }, name = this.name, visibility = this.visible || 'public') {
    if (!loopar.storage.get(driverName)?.expiringUrls) return { src, previewSrc: previewSrc || src };
    const base = `/assets/${visibility}`;
    const file = encodeURIComponent(name);
    return { src: `${base}/${file}`, previewSrc: `${base}/thumbnails/${file}` };
  }

  /** Files of the public library go into the folder they were uploaded to. */
  async #placeInFolder() {
    if (this.isPrivate || !this.#folder) return;
    const index = this.folderIndex();
    index.assign(this.name, this.#folder);
    await index.save();
  }

  folderIndex(app = this.app) {
    return new FolderIndex({ app: app || null, visibility: this.visible || 'public' });
  }

  /**
   * Write the asset's `{name}.meta.json` mirror — what the asset
   * middleware uses to resolve remote assets without touching the DB.
   * Writes to a .tmp file and renames so reads never see half-written JSON.
   */
  async #writeMirror({ src, previewSrc, bytes }) {
    if (!this.name) return;

    const dir = loopar.getAssetPath({
      app: this.app,
      visibility: this.visible || 'public',
    });
    await fs.promises.mkdir(dir, { recursive: true });

    const mirrorPath = path.join(dir, `${this.name}.meta.json`);
    // The same bytes stored again (another user, same file): it stays the
    // first uploader's.
    let uploadedBy = this.uploaded_by ?? null;
    try {
      const previous = JSON.parse(fs.readFileSync(mirrorPath, 'utf8'));
      if (previous?.uploaded_by) uploadedBy = previous.uploaded_by;
    } catch { /* first write */ }
    const data = {
      version: 1,
      name: this.name,
      type: this.type || null,
      extention: this.extention || null,
      size: bytes ?? this.size ?? null,
      storage_driver: this.storage_driver || 'local',
      external_id: this.external_id || null,
      external_url: this.external_url || null,
      src,
      previewSrc,
      app: this.app || null,
      visibility: this.visible || 'public',
      ...(this.#owner ? { owner: this.#owner } : {}),
      uploaded_by: uploadedBy,
      updated_at: new Date().toISOString(),
    };

    const tmpPath = `${mirrorPath}.tmp`;
    await fs.promises.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    await fs.promises.rename(tmpPath, mirrorPath);
  }

  async #deleteMirror() {
    if (!this.name) return;
    const dir = loopar.getAssetPath({
      app: this.app,
      visibility: this.visible || 'public',
    });
    const mirrorPath = path.join(dir, `${this.name}.meta.json`);
    try {
      await fs.promises.unlink(mirrorPath);
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        console.warn('[File Manager] mirror unlink failed:', err?.message || err);
      }
    }
  }

  async delete() {
    // No DB row: if the entity wasn't hydrated, the mirror says which driver
    // owns the bytes. Checked on external_id, not storage_driver: that field
    // defaults to "local", so a remote file (S3, Cloudinary) was "deleted"
    // through the local driver and stayed in its bucket.
    if (!this.external_id) {
      const mirror = this.#readMirror();
      if (mirror) {
        this.storage_driver = mirror.storage_driver || this.storage_driver;
        this.external_id = mirror.external_id;
      }
    }

    // Physical deletion goes through the storage that holds the file
    // (`local` as default). If that storage is no longer configured,
    // `for()` throws and the mirror stays: dropping it would orphan the
    // bytes in a bucket nothing points to. A `reference` asset has no
    // bytes of ours — skip it.
    const driverName = this.storage_driver || 'local';
    if (driverName !== 'reference') {
      const driver = loopar.storage.for(driverName);
      await driver.delete({
        externalId: this.external_id,
        storedName: this.name,
        app: this.app,
        visibility: this.visible || 'public',
      });
    }

    // Drop the mirror so the read path stops resolving this asset.
    await this.#deleteMirror();
    freeStorage();

    if (!this.isPrivate) {
      const index = this.folderIndex();
      if (index.files[this.name]) {
        index.forget(this.name);
        await index.save();
      }
    }
  }

  /** The files of one storage root: the tenant's (`app` empty) or an app's. */
  readRoot(app = null) {
    const visibility = this.visible || 'public';
    const dir = loopar.getAssetPath({ app: app || null, visibility });
    if (!fs.existsSync(dir)) return [];

    const entries = fs.readdirSync(dir);
    // Binaries in this dir, to tell mirrors with an adjacent binary apart.
    const binaries = new Set(entries.filter((f) => !f.endsWith('.meta.json') && !f.endsWith('.tmp')));
    const readMirror = (file) => {
      try { return JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')); } catch { return null; }
    };
    const rows = [];

    for (const file of entries) {
      if (file.endsWith('.tmp')) continue;

      // A mirror alone is a remote-driver asset; a mirror beside its binary
      // only adds who uploaded it (read below).
      if (file.endsWith('.meta.json')) {
        const name = file.slice(0, -'.meta.json'.length);
        if (binaries.has(name)) continue;
        const meta = readMirror(file);
        if (!meta) continue;
        rows.push({
          name,
          created_at: meta.updated_at ? new Date(meta.updated_at) : null,
          extention: meta.extention || name.split('.').pop(),
          size: meta.size ?? null,
          type: meta.type,
          app: app || null,
          storage_driver: meta.storage_driver,
          external_id: meta.external_id,
          external_url: meta.external_url,
          // src/previewSrc let the client render the preview directly, and
          // are what a picker puts in a record: the stable /assets path for
          // a storage whose links expire.
          ...this.#referenceUrls(meta.storage_driver, meta, name, visibility),
          uploaded_by: meta.uploaded_by ?? null,
        });
        continue;
      }

      let stat;
      try { stat = fs.statSync(path.join(dir, file)); } catch { continue; }
      if (stat.isDirectory()) continue;

      const meta = entries.includes(`${file}.meta.json`) ? readMirror(`${file}.meta.json`) : null;
      const type = this.getFileType({ name: file });
      const src = `/assets/${visibility}/${file}`;
      // The preview: its thumbnail when one was generated (uploads), else the
      // file itself (apps' assets, svg) — never a URL that answers 404.
      const thumbnail = type === 'image' && fs.existsSync(path.join(dir, 'thumbnails', file));
      rows.push({
        name: file,
        created_at: stat.birthtime,
        extention: file.split('.').pop(),
        size: stat.size,
        type,
        app: app || null,
        src,
        previewSrc: thumbnail ? `/assets/${visibility}/thumbnails/${file}` : src,
        uploaded_by: meta?.uploaded_by ?? null,
      });
    }

    return rows;
  }

  /** The libraries a user can browse: the workspace's and each installed app's. */
  drives() {
    const apps = Object.keys(loopar.installedApps || {}).sort(byName);
    return [
      { app: null, writable: true },
      ...apps.map((app) => ({ app, writable: !sourceLockEnabled() })),
    ];
  }

  /** A drive by app name ('' / null = the workspace). Throws when unknown. */
  drive(app) {
    const drive = this.drives().find((d) => (d.app || '') === (app || ''));
    if (!drive) loopar.throw({ code: 404, message: `Unknown file library: ${app}` });
    return drive;
  }

  /** Scope 'own': only the files the user uploaded (apps' assets have no uploader). */
  #ownOnly() {
    const user = loopar.auth.user();
    return user !== 'Administrator'
      && PermissionManager.scope(this.__ENTITY__.name, 'list', user) === SCOPE.OWN;
  }

  /** The files of `app`'s library the user may see, each with its folder. */
  libraryFiles(app = null, index = this.folderIndex(app)) {
    const user = loopar.auth.user();
    const ownOnly = this.#ownOnly();
    return this.readRoot(app)
      .filter((row) => !ownOnly || (row.uploaded_by && row.uploaded_by === user))
      .map((row) => ({ ...row, folder: index.folderOf(row.name) }));
  }

  /**
   * One screen of the explorer: the folders and files of `folder` in the
   * `app` library (the workspace's when empty). With `search`, everything
   * below `folder` whose name matches, at any depth.
   */
  async browse({ app = null, folder = '', search = '', sort = 'name', order = 'asc', page = 1, pageSize = PAGE_SIZE }: Record<string, any> = {}) {
    app = app || null;
    const drive = this.drive(app);
    this.app = app;
    const index = this.folderIndex(app);

    let current = '';
    try { current = normalizeFolder(folder); } catch { current = ''; }
    if (!index.has(current)) current = '';

    sort = SORTS.has(sort) ? sort : 'name';
    order = order === 'desc' ? 'desc' : 'asc';
    const term = String(search || '').trim().toLowerCase();

    const files = this.libraryFiles(app, index);

    // Items inside each folder (subfolders + files), for the folder tiles.
    const counts = {};
    for (const f of index.all()) {
      const parent = parentOf(f);
      if (parent) counts[parent] = (counts[parent] || 0) + 1;
    }
    for (const row of files) if (row.folder) counts[row.folder] = (counts[row.folder] || 0) + 1;

    const folderRows = (term
      ? index.all().filter((f) => f !== current && within(f, current) && baseOf(f).toLowerCase().includes(term))
      : index.children(current)
    ).map((f) => ({ name: baseOf(f), path: f, parent: parentOf(f), items: counts[f] || 0 }));

    const fileRows = term
      ? files.filter((row) => within(row.folder, current) && row.name.toLowerCase().includes(term))
      : files.filter((row) => row.folder === current);

    const time = (row) => (row.created_at ? new Date(row.created_at).getTime() : 0);
    const compare = {
      name: (a, b) => byName(a.name, b.name),
      size: (a, b) => (a.size ?? -1) - (b.size ?? -1) || byName(a.name, b.name),
      date: (a, b) => time(a) - time(b) || byName(a.name, b.name),
    }[sort];
    const direction = order === 'desc' ? -1 : 1;
    fileRows.sort((a, b) => direction * compare(a, b));
    // Folders always come first, by name (in the order asked when sorting by name).
    folderRows.sort((a, b) => (sort === 'name' ? direction : 1) * byName(a.path, b.path));

    const items = [...folderRows.map((f) => ({ kind: 'folder', ...f })), ...fileRows.map((f) => ({ kind: 'file', ...f }))];
    pageSize = Math.min(Math.max(parseInt(pageSize) || PAGE_SIZE, 1), 500);
    const totalRecords = items.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
    page = Math.min(Math.max(parseInt(page) || 1, 1), totalPages);
    const slice = items.slice((page - 1) * pageSize, page * pageSize);

    return {
      // The workspace's space, when its plan sets one ({ limit, used } in bytes).
      storage: storageUsage(),
      drive: app,
      drives: this.drives(),
      writable: drive.writable,
      folder: current,
      path: current ? current.split('/') : [],
      search: term ? String(search).trim() : '',
      sort,
      order,
      folders: slice.filter((i) => i.kind === 'folder').map(({ kind, ...f }) => f),
      files: slice.filter((i) => i.kind === 'file').map(({ kind, ...f }) => f),
      tree: index.all(),
      pagination: { page, pageSize, totalPages, totalRecords },
    };
  }

  /** Moves files of this library (`this.app`) into `folder`. */
  async moveFiles(names = [], folder = '') {
    const target = normalizeFolder(folder);
    const index = this.folderIndex();
    if (!index.has(target)) loopar.throw('Folder not found');
    const existing = new Set(this.readRoot(this.app).map((row) => row.name));
    for (const name of names) {
      if (!existing.has(name)) loopar.throw({ code: 404, message: `File [${name}] not found` });
      index.assign(name, target);
    }
    await index.save();
    return target;
  }

  async createFolder(parent = '', name = '') {
    const index = this.folderIndex();
    const base = normalizeFolder(name);
    if (!base || base.includes('/')) loopar.throw('Invalid folder name');
    const target = joinFolder(normalizeFolder(parent), base);
    if (!index.has(parentOf(target))) loopar.throw('Folder not found');
    index.create(target);
    await index.save();
    return target;
  }

  async renameFolder(folder = '', name = '') {
    const index = this.folderIndex();
    const from = normalizeFolder(folder);
    const base = normalizeFolder(name);
    if (!base || base.includes('/')) loopar.throw('Invalid folder name');
    const to = joinFolder(parentOf(from), base);
    index.rename(from, to);
    await index.save();
    return to;
  }

  async deleteFolder(folder = '') {
    const index = this.folderIndex();
    index.remove(normalizeFolder(folder), this.readRoot(this.app).map((row) => row.name));
    await index.save();
  }

  loadFile(file?) {
    // 1. Local binary (LocalDriver assets).
    file ??= this.getStatFile();

    if (file) {
      this.file_ref = JSON.stringify([{
        name: this.name,
        type: this.getFileType({name: this.name, ...file}),
        size: this.size,
        src: `/assets/${this.visible || "public"}/${this.name}`
      }]);

      this.size = file.size;
      this.created_at = file.birthtime;
      this.extention = this.name.split('.').pop();
      this.type = this.getFileType({name: this.name, ...file});
      this.name = this.name;

      return true;
    }

    // 2. No binary — fall back to the mirror (remote-driver assets leave
    //    only `{name}.meta.json` on disk).
    const mirror = this.#readMirror();
    if (mirror) {
      this.file_ref = JSON.stringify([{
        name: this.name,
        type: mirror.type || this.getFileType({name: this.name}),
        size: mirror.size,
        src: mirror.src,
        previewSrc: mirror.previewSrc,
      }]);

      this.size = mirror.size;
      this.extention = mirror.extention || this.name.split('.').pop();
      this.type = mirror.type || this.getFileType({name: this.name});
      this.storage_driver = mirror.storage_driver;
      this.external_id = mirror.external_id;
      this.external_url = mirror.external_url;

      return true;
    }

    return false;
  }

  /** Who uploaded this file (its mirror), or null: an app's asset, or older than the field. */
  uploadedBy() {
    return this.#readMirror()?.uploaded_by ?? null;
  }

  /**
   * Read a mirror from disk (own name by default; `save()` passes one
   * for its collision check). Returns parsed metadata or null.
   */
  #readMirror(name = this.name) {
    if (!name) return null;
    const dir = loopar.getAssetPath({
      app: this.app,
      visibility: this.visible || 'public',
    });
    const mirrorPath = path.join(dir, `${name}.meta.json`);
    try {
      const raw = fs.readFileSync(mirrorPath, 'utf8');
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  /**
   * One page of the images of a library folder, for a Gallery with source
   * "Server": `app` the library (null = the workspace's), `folder` the
   * virtual folder ('' = its root, an unknown one = its root). Rows carry
   * only what a picture needs — this answers public page requests.
   */
  async galleryPage({ app = null, folder = '', page = 1, pageSize = 10 }: Record<string, any> = {}) {
    app = app || null;
    this.drive(app);
    const index = this.folderIndex(app);
    let current = '';
    try { current = normalizeFolder(folder); } catch { current = ''; }
    if (!index.has(current)) current = '';

    const images = this.readRoot(app)
      .filter((row) => row.type === 'image' && index.folderOf(row.name) === current)
      .sort((a, b) => byName(a.name, b.name));

    pageSize = Math.min(Math.max(parseInt(pageSize) || 10, 1), 50);
    const totalRecords = images.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
    page = Math.min(Math.max(parseInt(page) || 1, 1), totalPages);

    return {
      rows: images.slice((page - 1) * pageSize, page * pageSize)
        .map(({ name, src, previewSrc, type, size }) => ({ name, src, previewSrc, type, size })),
      pagination: { page, pageSize, totalPages, totalRecords },
    };
  }

  /** The list of a File Manager is its explorer (see `browse`). */
  async getList({ rowsOnly = false, ...location }: Record<string, any> = {}) {
    const explorer = await this.browse(location);
    return Object.assign(rowsOnly ? {} : await this.__meta__(), {
      rows: explorer.files,
      pagination: { ...explorer.pagination, __ENTITY__: this.__ENTITY__.name },
      explorer,
    });
  }

  async getPrivateFile() {
    return null;
  }
}