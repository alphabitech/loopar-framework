import path from 'node:path';
import { BaseController, loopar } from 'loopar';
import { pluralize } from 'inflection';
import { codeFiles, saveCode, unappliedCode, CORE_RUN } from 'loopar/core/document/entity-code';
import { codeTypes } from 'loopar/core/document/code-types';
import { coreEnv } from 'loopar/core/config/core-config';
import { assertAppsLoad } from 'loopar/bin/code-check';
import { restartCoreProcess } from 'loopar/bin/process-manager';

const getTypes = () => Object.values(loopar.getTypes()).reduce((acc, type) => {
  acc.push({
    name: type.__NAME__,
    label: pluralize(type.__BUILD__ || type.__ENTITY__)
  });
  return acc;
}, []);

export default class EntityController extends BaseController {
  static postOnlyActions = ['saveCode', 'applyCode'];
  /** An app's source: no wildcard grant reaches it, only `*:*` or a grant naming it. */
  static restrictedActions = ['code', 'codeTypes', 'saveCode', 'applyCode'];

  /** Request param: the column an orphan-column action acts on. */
  declare column?: string;
  constructor(props) {
    super(props);
  }

  async actionBulkDelete() {
    loopar.throw("You can't delete Entities in bulk");
  }

  async actionList() {
    // Filters come from the URL query (document/list-state.js), empties already dropped.
    const data = loopar.getQ(this.document);

    const list = await loopar.getList(this.document, { data, q: (data && Object.keys(data).length > 0) ? data : null });

    const rows = list.rows.map(row => {
      const ref = loopar.getRef(row.name);
      return {
        ...row,
        is_single: ref?.is_single || 0,
        is_child: ref?.is_child || 0,
        is_storage: ref?.is_storage || 0,
        type: ref?.__ENTITY__ || "Entity",
      };
    });

    if(this.preloaded == true) {
      return {
        instance: this.getInstance(),
        rows: rows,
        pagination: list.pagination,
        q: list.q || {},
      }
    }

    list.rows = rows;

    return await this.render(list);
  }

  async actionOrphanColumns(){
    return await loopar.db.getOrphanColumns(this.name);
  }

  async actionReleaseColumn()  { return await loopar.db.releaseOrphanColumn(this.name, this.column); }
  async actionDropColumn() { 
    return await loopar.db.dropOrphanColumn(this.name, this.column); 
  }

  /** The folder of the document whose code is asked for (`name`), and what it is. */
  #source() {
    const ref = loopar.getRef(this.name);
    if (!ref?.__ROOT__) return loopar.throw({ code: 404, message: `${this.name} has no source files.` });
    return {
      // __ROOT__ starts with a slash: join, never resolve.
      dir: path.join(loopar.pathRoot, ref.__ROOT__),
      /** The same, from the project's root. */
      folder: ref.__ROOT__.replace(/^\/+/, ''),
      options: { builtWith: ref.__ENTITY__ || 'Entity', isChild: !!ref.is_child },
    };
  }

  /** The designer's "Code" tab: the files of a document (core/document/entity-code.ts). */
  async actionCode() {
    const { dir, folder, options } = this.#source();
    return { folder, files: codeFiles(dir, options), unapplied: unappliedCode(loopar.pathRoot), run: CORE_RUN };
  }

  /** The types one of its files needs, as it is being written: { file, content, known }. */
  async actionCodeTypes() {
    const { folder } = this.#source();
    const { file, content, known } = this.body || {};
    if (path.posix.normalize(String(file)) !== file || !file.startsWith(`${folder}/`)) {
      return loopar.throw({ code: 400, message: `"${file}" is not a file of ${this.name}.` });
    }
    const project = file.startsWith(`${folder}/client/`) ? 'client' : 'server';
    return codeTypes(loopar.pathRoot, file, String(content ?? ''), { known: known || {}, project });
  }

  /** Writes one of them: { file, content, hash }. */
  async actionSaveCode() {
    const { dir, options } = this.#source();
    const { file, content, hash } = this.body || {};
    try {
      // In production the client is served built: what was saved shows after a build.
      const needs_build = coreEnv() === 'production' && String(file).startsWith('client/');
      return { ...saveCode(dir, { file, content, hash }, options), needs_build, unapplied: unappliedCode(loopar.pathRoot) };
    } catch (e) {
      return loopar.throw({ code: 400, message: e.message });
    }
  }

  /**
   * Puts the saved server code to run: the core starts again, for every
   * tenant. Only when the installed apps load with it — otherwise the current
   * core goes on, and the answer says which files don't.
   */
  async actionApplyCode() {
    try {
      await assertAppsLoad(loopar.pathRoot);
    } catch (e) {
      if (!e.problems) throw e;
      return { applied: false, problems: e.problems.slice(0, 20) };
    }
    // After this answer reaches the browser: the core that sends it is the one replaced.
    setTimeout(() => { restartCoreProcess({ force: true }).catch((e) => console.error('[code] core restart failed:', e?.message || e)); }, 500);
    return { applied: true, run: CORE_RUN };
  }
}
