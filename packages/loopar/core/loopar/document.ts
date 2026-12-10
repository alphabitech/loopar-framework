import path from 'path';
import { pathToFileURL } from 'url';
import inflection from 'inflection';
import { documentManage } from '../document/document-manage.ts';
import { loopar } from '../loopar.ts';
import { Console } from './console.ts';
import { findSource } from '../source-files.ts';

const API_SUFFIX = '.api';
const apiModules = new Map(); // base path (no extension) -> Promise<module namespace>

type GetDocumentOptions = { ifNotFound?: unknown; parse?: boolean; requestContext?: object | null };

export abstract class Document extends Console {
  /**
   * What an entity exposes to other apps: the exports of `<entity>.api.ts`
   * (or `.js`) in the entity's own folder (`customer/customer.api.ts`).
   *
   *   const { createCustomer } = await loopar.api('Customer');
   *
   * The entity is found by name, like `getDocument()`: the caller never
   * knows which app or module holds it. A record's own behavior stays on
   * its document (`getDocument()`); the api holds what works without one.
   * Only entities of the apps installed in this workspace answer.
   */
  async api(entity) {
    const ref = this.getRef(entity);
    const installed = new Set(['loopar', 'core', ...Object.keys(this.installedApps || {})
      .map((a) => inflection.transform(a, ['capitalize', 'dasherize']).toLowerCase())]);
    if (!ref || !installed.has(ref.__APP_KEY__)) {
      this.throw({ code: 404, message: `${entity}: not available in this workspace.` });
    }

    const base = path.join(this.pathRoot, ref.__ROOT__, `${path.basename(ref.__ROOT__)}${API_SUFFIX}`);
    if (!apiModules.has(base)) {
      const file = findSource(base);
      apiModules.set(base, file ? import(pathToFileURL(file).href) : Promise.resolve(null));
    }

    const api = await apiModules.get(base);
    if (!api) this.throw({ code: 404, message: `${ref.__NAME__} exposes no api (${path.basename(base)}.ts|js).` });
    return api;
  }

  getEntity<K extends keyof LooparDocuments>(entity: K, data?: Record<string, any> | null, options?: { ifNotFound?: unknown; parse?: boolean }): Promise<LooparDocuments[K]>;
  getEntity(entity: string, data?: Record<string, any> | null, options?: { ifNotFound?: unknown; parse?: boolean }): Promise<any>;
  async getEntity(entity, data = null, { ifNotFound = 'throw', parse = false } = {}) {
    const ref = this.getRef(entity);

    return await documentManage.getDocument(ref.__ENTITY__, ref.__NAME__, data, { ifNotFound, parse });
  }

  /**
   * A document of `document` (entity name): the record `name`, or the single
   * document (no name). `data`: values to set on it. `ifNotFound`: 'throw'
   * (default), 'new', or the value to return.
   *
   * A literal entity name gives its model's type (LooparDocuments, which each
   * model fills); a name only known at runtime gives a loose document.
   */
  getDocument<K extends keyof LooparDocuments>(document: K, name?: string | null, data?: Record<string, any> | null, options?: GetDocumentOptions): Promise<LooparDocuments[K]>;
  getDocument(document: string, name?: string | null, data?: Record<string, any> | null, options?: GetDocumentOptions): Promise<any>;
  async getDocument(document: string, name?: string | null, data: Record<string, any> | null = null, { ifNotFound = 'throw', parse = false, requestContext = null }: GetDocumentOptions = {}) {
    return await documentManage.getDocument(document, name, data, { ifNotFound, parse, requestContext });
  }

  /** A new document of `document` (entity name), with `data` set on it. */
  newDocument<K extends keyof LooparDocuments>(document: K, data?: Record<string, any> | null): Promise<LooparDocuments[K]>;
  newDocument(document: string, data?: Record<string, any> | null): Promise<any>;
  async newDocument(document: string, data: Record<string, any> | null = {}) {
    return await documentManage.newDocument(document, data);
  }

  async deleteDocument(document, name, { sofDelete = true, force = false, ifNotFound = null } = {}) {
    const Doc = await this.getDocument(document, name);
    await Doc.delete({ sofDelete, force });
  }

  async getList(document, { data = {}, fields = null, filters = {}, orderBy = 'name', limit = 10, offset = 0, q = null, page = null, pageSize = 10, sort = null, rowsOnly = false, unscoped = false } = {}, ifNotFound = null) {
    const doc = await this.newDocument(document, data);
    return await doc.getList({ 
      pageSize,
      fields, 
      filters, 
      orderBy, limit, offset, page: page || loopar.getPage(document),
      sort,
      rowsOnly,
      unscoped,
      q 
    });
  }

  async getListToForm(document, { data = {}, fields = null, filters = {}, orderBy = 'name', limit = 10, offset = 0, q = null, page = null, sort = null, rowsOnly = false } = {}, ifNotFound = null) {
    const doc = await this.newDocument(document, data);
    return await doc.getListToForm({ 
      fields, 
      filters, 
      orderBy, 
      limit, offset, page: page || loopar.getPage(document),
      sort,
      rowsOnly,
      q
    });
  }
}