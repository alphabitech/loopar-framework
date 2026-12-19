
'use strict';

import { BaseController, loopar, SCOPE } from 'loopar';

/**
 * File Manager: a file explorer over the workspace's library and each
 * installed app's (see the model's `browse`). Folders are virtual
 * (file-folders.ts): moving a file never changes its URL.
 *
 * Files have no table: who uploaded one lives in its mirror (`uploaded_by`).
 * With scope 'own' a user lists (model getList), opens, moves and deletes
 * only the files it uploaded.
 */
export default class FileManagerController extends BaseController {
  /** Request param: the app whose files the request acts on. */
  declare app?: string;
  constructor(props) {
    super(props);
  }

  /** Request params: the query, then the body. */
  #params() {
    return { ...(this.query || {}), ...(this.body || {}) };
  }

  /**
   * Where the explorer is: library (app), folder, search, sort and page.
   * `module` names the library by a module (its app): pickers inside the
   * designer of a page know the page's module, not its app.
   */
  async #location() {
    const p = this.#params();
    const app = p.app || (p.module ? await loopar.db.getValue("Module", "app_name", String(p.module)) : null);
    return {
      app: app || null,
      folder: p.folder || '',
      search: p.search || '',
      sort: p.sort || 'name',
      order: p.order || 'asc',
      page: parseInt(p.page) || 1,
    };
  }

  /** The model bound to a library, refusing writes to one that is read-only. */
  async #library(app, { write = false }: Record<string, any> = {}) {
    const document = await loopar.newDocument("File Manager");
    const drive = document.drive(app || null);
    if (write && !drive.writable) {
      loopar.throw({ code: 403, message: "App files are read-only here: change them in development and deploy." });
    }
    document.app = drive.app;
    return document;
  }

  /** No row to read the owner from: the file's mirror says who uploaded it. */
  async isOwner(name, user = loopar.auth.user(), app = this.app) {
    if (!name) return null;
    const file = await loopar.newDocument("File Manager");
    file.name = name;
    file.app = app || null;
    if (!file.loadFile()) return null;
    const uploader = file.uploadedBy();
    return !!uploader && uploader === user;
  }

  /** Refuse a file that isn't the user's when its grant is scoped 'own'. */
  async #assertOwnFile(name, app = this.app) {
    if (this.ownerScope() !== SCOPE.OWN) return;
    if (await this.isOwner(name, loopar.auth.user(), app) === false) {
      loopar.throw({ code: 403, message: 'You do not have permission over this file' });
    }
  }

  /** Folders have no owner: only a grant over every file reorganizes them. */
  #assertAllScope() {
    if (this.ownerScope() !== SCOPE.ALL) {
      loopar.throw({ code: 403, message: 'You do not have permission to change folders' });
    }
  }

  #names() {
    const names = this.#params().names;
    const list = Array.isArray(names) ? names : (typeof names === 'string' && names ? [names] : []);
    return list.map(String).filter(Boolean);
  }

  async actionList() {
    const document = await loopar.newDocument("File Manager");
    return await this.render(await document.getList(await this.#location()));
  }

  /** The explorer's data without a page render (navigation inside a picker). */
  async actionBrowse() {
    const document = await loopar.newDocument("File Manager");
    return { status: 200, success: true, explorer: await document.browse(await this.#location()) };
  }

  /**
   * Uploads into the library (`app`) and folder the explorer is at.
   * `conflict` for a name the library already has: "keep" (default) stores
   * the new one beside it (renamed unless the content is the same) and
   * "replace" puts the new content under the same name — same URL, so every
   * record and page that uses it shows the new file.
   *
   * The library can be named by a module too (its app). With
   * `fallback: "workspace"`, an app library that is read-only here (an
   * installed app in production) takes the upload into the workspace's
   * instead of refusing it: an editor that puts an app's images in the app
   * while it is developed, and a record's in the workspace once deployed.
   */
  async actionUpload() {
    const files = (this.req.files || []) as any[];
    const { folder, conflict, fallback } = this.#params();
    let { app } = await this.#location();
    if (app && fallback === 'workspace') {
      const probe = await loopar.newDocument("File Manager");
      const drive = probe.drives().find((d) => d.app === app);
      if (!drive?.writable) app = null;
    }
    const names = [];
    const uploaded = [];

    if (!files.length) {
      return loopar.throw('No files uploaded');
    }

    const library = await this.#library(app, { write: true });
    const existing = new Set(library.readRoot(library.app).map((row) => row.name));

    for (const file of files) {
      const fileManager = await loopar.newDocument("File Manager");
      fileManager.app = library.app;
      fileManager.folder = folder || '';
      fileManager.reqUploadFile = file;

      if (conflict === 'replace' && existing.has(fileManager.name)) {
        await this.#assertOwnFile(fileManager.name, library.app);
        const previous = await loopar.newDocument("File Manager");
        previous.name = fileManager.name;
        previous.app = library.app;
        await previous.delete();
      }

      await fileManager.save();
      names.push(fileManager.name);
      uploaded.push({ name: fileManager.name, src: fileManager.metaFile().src });
    }

    // The explorer shows each upload's state: no toast per file. `files`
    // gives each upload's link, for callers that use it at once (an editor
    // inserting an image).
    return this.success(names.join(', ') + ' uploaded successfully', { names, files: uploaded, notify: false });
  }

  /** Which of `names` (files about to be uploaded) the library already has. */
  async actionCheckNames() {
    const { app } = this.#params();
    const library = await this.#library(app);
    const have = new Set(library.libraryFiles(library.app).map((row) => row.name));
    const existing = this.#names().filter((name) => have.has(library.normalizeFileName(name)));
    return { status: 200, success: true, existing };
  }

  async actionUpdate() {
    const document = await loopar.newDocument("File Manager", this.hasData() ? this.data : null);

    const file = this.__REQ_FILES__ ? this.__REQ_FILES__[0] : null

    if (file) {
      document.reqUploadFile = file;
      document.name = file.originalname || file.name;
      document.size = file.size;
      document.type = file.type;
      document.extention = file.originalname.split('.').pop();
    }else{
      await this.#assertOwnFile(this.name);
      document.name = this.name;
      document.app = this.app;
      document.visible = "public";

      if(!document.loadFile(this.__REQ_FILES__ ? this.__REQ_FILES__[0] : null)){
        return this.notFound(`File [${this.name}] not found`);
      }
    }

    document.__document_status__ = "Active";

    if (this.hasData()) {
      await document.save();

      if(this.name !== document.name) {
        return this.redirect("update?name=" + document.name);
      }
      
      return await this.success(
        `File ${document.name} saved successfully`, { name: document.name }
      );
    } else {
      return await this.render({ ...await document.__meta__(), ...this.response || {} });
    }
  }

  /** Deletes one file (`file_name`) or several (`names`) of a library. */
  async actionDelete() {
    const { app, file_name } = this.#params();
    const names = file_name ? [String(file_name)] : this.#names();
    if (!names.length) loopar.throw('No files selected');

    const library = await this.#library(app, { write: true });
    const existing = new Set(library.readRoot(library.app).map((row) => row.name));
    for (const name of names) {
      if (!existing.has(name)) loopar.throw({ code: 404, message: `File [${name}] not found` });
      await this.#assertOwnFile(name, library.app);
    }

    for (const name of names) {
      const fileManager = await loopar.newDocument("File Manager");
      fileManager.name = name;
      fileManager.app = library.app;
      await fileManager.delete();
    }

    return this.success(names.length === 1 ? 'File deleted successfully' : `${names.length} files deleted`);
  }

  async actionMoveFiles() {
    const { app, folder } = this.#params();
    const names = this.#names();
    if (!names.length) loopar.throw('No files selected');

    const library = await this.#library(app, { write: true });
    for (const name of names) await this.#assertOwnFile(name, library.app);
    const target = await library.moveFiles(names, folder || '');

    return this.success(
      names.length === 1 ? `Moved to ${target || 'the root folder'}` : `${names.length} files moved to ${target || 'the root folder'}`,
      { folder: target }
    );
  }

  async actionNewFolder() {
    const { app, folder, name } = this.#params();
    const library = await this.#library(app, { write: true });
    const created = await library.createFolder(folder || '', name || '');
    return this.success(`Folder ${name} created`, { folder: created });
  }

  async actionRenameFolder() {
    this.#assertAllScope();
    const { app, folder, name } = this.#params();
    const library = await this.#library(app, { write: true });
    const renamed = await library.renameFolder(folder || '', name || '');
    return this.success('Folder renamed', { folder: renamed });
  }

  async actionDeleteFolder() {
    this.#assertAllScope();
    const { app, folder } = this.#params();
    const library = await this.#library(app, { write: true });
    await library.deleteFolder(folder || '');
    return this.success('Folder deleted');
  }

  async actionView() {
    this.client = "view";
    if(!this.name) {
      return loopar.throw("File name is required");
    }

    await this.#assertOwnFile(this.name);
    const fileManager = await loopar.newDocument("File Manager");
    fileManager.name = this.name;
    fileManager.app = this.app;
    if(await fileManager.loadFile()){
      return await this.render(await fileManager.__meta__());
    }else{
      return await this.notFound(`File [${this.name}] not found`);
    }
  }
}
