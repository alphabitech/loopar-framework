'use strict'

import { __ } from '../global/i18n.ts';
import AuthController from "../auth/AuthController.ts";
import { loopar } from "loopar";
import { titleize } from "inflection";
import {merge} from "es-toolkit/object";

/** A toast the client shows with a response. */
export interface Notify { type?: string; message?: string | Record<string, any> }

/** Options of success() / error(): extra keys travel in the response; `notify: false` sends no toast. */
export type ResponseOptions = { notify?: Notify | false; [key: string]: unknown };

/** A response of success() / error(). */
export type ActionResponse = {
  status: number;
  /** Usually text; an action may answer with data in its place. */
  message: string | Record<string, any>;
  notify?: Notify;
  [key: string]: unknown;
};

export default class CoreController extends AuthController {
  /** Folder of the entity (client views live in its `client/`). */
  declare controllerPath?: string;
  /**
   * Client entry and view of the response (see clientEntry): set by an
   * action when they differ from what the action implies.
   */
  declare entry?: string;
  declare client?: string;

  // Query params of the select/search action (actionSearch).
  declare module?: string;
  declare q?: string;
  declare page?: number | string;
  declare limit?: number | string;
  declare filter_field?: string;
  declare filter_value?: unknown;
  declare group_by?: string;
  declare filters?: unknown;
  declare source_entity?: string;
  declare parent_field?: string;
  /** Files of a multipart request (router). */
  declare __REQ_FILES__?: any[];

  defaultImporterFiles = ['index', 'form'];
  response = {};

  #actionMethod(action) {
    const name = loopar.utils.Capitalize(action);
    return this[`publicAction${name}`] && !this.isRevokedPublicAction(action)
      ? `publicAction${name}`
      : `action${name}`;
  }

  async sendAction(action) {
    const requested = action;
    action = this.#actionMethod(action);

    if (typeof this[action] !== 'function') {
      return await this.notFound({
        code: 404,
        title: "Action not found",
        description: `The action "${requested}" was not found.`
      });
    }

    await this.beforeAction();

    // Authorization may downgrade the action (update → view for read-only users).
    if (this.action && this.action !== requested) action = this.#actionMethod(this.action);

    return await this[action]();
  }

  /**
   * Not found: the error data for AJAX callers; a page throws it to the error
   * pipeline. `{ code, title, description }`, or
   * `notFound(title, description)` / `notFound(description)`.
   */
  async notFound(options: { code?: number | string; title?: string; description?: string } | string = {}, detail?: string) {
    let { code = 404, title = "Not Found", description = "The page you are looking for does not exist" } =
      typeof options === 'string' ? {} : options;
    if (typeof options === 'string') {
      code = "404";
      title = !detail ? "Not Found" : options;
      description = detail || options;
    }

    const data = {
      code: code || 404,
      title: title || `Document ${titleize(this.document)} not found`,
      description: description || "The document you are looking for does not exist",
    };

    const isAjax = this.method === "POST" || this.req?.__WORKSPACE_NAME__ === "api";
    if (isAjax) {
      return data;
    }
    // A page: the error pipeline renders it (standalone error view, real status).
    // Rendered here as a document view, it lost its data and answered 200.
    return loopar.throw({ code: Number(data.code) || 404, title: data.title, message: data.description });
  }

  async servePrivateFile(file) {
    await this.beforeAction();

    const document = await loopar.newDocument("File Manager", {
      name: file
    });

    const privateFile = await document.getPrivateFile();
    if (!privateFile) {
      return await this.notFound({
        code: 404,
        title: "Source not found",
        description: `The soruce ${file} not found.`,
      });
    }
    if (privateFile.error) {
      return await this.notFound({
        code: 403,
        title: "Access Denied",
        description: privateFile.error,
      });
    }
    if (privateFile.path) {
      const filePath = loopar.makePath(loopar.pathRoot, privateFile.path);
      if (filePath) {
        const fileName = privateFile.name || file;
        const fileType = privateFile.type || "application/octet-stream";
        const fileSize = privateFile.size || 0;
      }
    }

    (document as Record<string, any>).data = { file }

    return await this.render(document);
  }

  /**
   * Returns a redirect payload for the client.
   * @param {string|null} url
   * @param {{ hard?: boolean }} [opts]
   */
  /**
   * `notify` (string or `{ type, message }`) travels with the redirect so the
   * client shows a toast. No `message` key on purpose: the client resolves
   * `success` with `data.message || data`, and a message would replace the
   * payload (redirect, name) for callers that read it.
   */
  redirect(url: string | null = null, { hard = false, notify = null }: { hard?: boolean; notify?: string | Notify | null } = {}) {
    const response: { redirect: string | null; hardRedirect: boolean; notify?: Notify } = { redirect: url, hardRedirect: hard };
    if (notify) {
      response.notify = typeof notify === "string"
        ? { type: "success", message: __(notify) }
        : { type: notify.type || "success", message: __(notify.message) };
    }
    return response;
  }

  /**
   * Returns a raw-HTML payload: the router sends `body` as-is (text/html)
   * instead of running the workspace SSR. For tiny self-contained pages a
   * navigation endpoint must answer directly — e.g. the OAuth popup-close
   * page, which just postMessages the opener and closes itself.
   * Ignored on the AJAX channel (those requests always get JSON).
   */
  html(body, { status = 200 } = {}) {
    return { __RAW_HTML__: true, status, body, contentType: 'text/html' };
  }

  refresh(url = null) {
    if (url) return this.redirect(url, { hard: false });
    return { refresh: 'soft' };
  }

  reload(url = null) {
    if (url) return this.redirect(url, { hard: true });
    return { refresh: 'hard' };
  }

  async getError(code, { title = "Error", message = "An error occurred..", frame = null, stack = null } = {}) {
    const document = await loopar.newDocument("Error");

    return await this.render({
      ...await document.__meta__(),
      data: {
        code,
        title,
        message,
        ...(frame ? { frame } : {}),
        ...(stack ? { stack } : {}),
      }
    });
  }

  async render(meta, options={}) {
    if(meta.__meta__){
      meta = {
        //...meta,
        ...await meta.__meta__(),
        ...options,
      }
    }else{
      meta = {
        ...meta,
        ...options
      }
    }
    
    return merge(meta, {
      key: this.getKey(),
      instance: this.getInstance(),
      meta: {
        // exactTitle: written by the site (an seo title, a record's title), kept as is.
        title: meta.exactTitle || titleize((meta.title || (this.isListAction() ? null : this.name) || this.document || "Document").toString()),
        action: this.action,
      },
      entry: this.clientEntry(meta),
      entryPoint: this.clientImporter(meta),
    });
  }

  /**
   * Client entry for this request: which document entry (`form` | `list` |
   * `view` | `page` | `report` | `auth` | `installer` | ...) mounts the
   * Document on the client (see src/document/entry/entries.js). The app's own
   * view (if any) renders inside it.
   *
   * Resolution: `this.entry` (explicit, when the entry differs from the view
   * file suffix — e.g. a list rendered by a `view` action) → `this.client` →
   * the `print` action → Page/View entities are `view` → by action.
   */
  clientEntry(Document) {
    if (!Document) return null;
    if (this.entry) return this.entry;
    if (this.client) return this.client;
    if (this.action === "print") return "print";
    if (["Page", "View", "Desk Page"].includes(Document.Entity?.type)) return "view";

    const action = this.action;
    if (['create', 'update'].includes(action)) return "form";
    if (['list', 'index'].includes(action)) return "list";
    return "view";
  }

  /**
   * Optional per-entity view module name (`<entity>-<suffix>`), where the
   * suffix is `this.client` or the action-derived kind. Apps only ship that
   * file when the view needs custom logic; otherwise the entry renders its default.
   */
  clientImporter(Document) {
    if (!Document) return null;
    const suffix = this.client || (this.action === "print" ? "print"
      : ["Page", "View", "Desk Page"].includes(Document.Entity?.type) ? "view"
      : ['create', 'update'].includes(this.action) ? "form"
      : ['list', 'index'].includes(this.action) ? "list" : "view");

    const name = Document.Entity.name;

    return `${loopar.utils.decamelize(name, { separator: '-' })}-${suffix}`
  }

  /** In a list `?name=` is a search filter, not the record: lists keep one identity (key, title). */
  isListAction() {
    return ['list', 'index'].includes(this.action);
  }

  getKey(route = this.dictUrl) {
    if (this.isListAction()) return loopar.utils.urlHash({ pathname: route.pathname });
    return loopar.utils.urlHash(route);
  }

  getInstance(route = this.dictUrl) {
    return loopar.utils.urlInstance(route);
  }

  async actionSearch() {
    const document = await loopar.newDocument(this.document, { module: this.module });
    return await document.getListToSelectElement(this.q, {
      page: this.page,
      limit: this.limit,
      filterField: this.filter_field,
      filterValue: this.filter_value,
      groupBy: this.group_by,
      filters: this.filters,
      sourceEntity: this.source_entity,
      parentField: this.parent_field,
    });
  }

  /**
   * Build a standard success response.
   * Always emits a `notify` (toast) by default; pass `notify: false` to suppress.
   */
  async success(message?: string | Record<string, any>, options: ResponseOptions = {}): Promise<ActionResponse> {
    const { notify, ...rest } = options;
    const text = __(message || "Success");

    const response: ActionResponse = {
      status: 200,
      success: true,
      message: text,
      ...rest,
    };

    if (notify !== false) {
      response.notify = {
        type: notify?.type || "success",
        message: notify?.message || text,
      };
    }

    return response;
  }

  /**
   * Build a standard error response.
   * Always emits a `notify` (toast) by default; pass `notify: false` to suppress.
   */
  async error(message?: string | Record<string, any>, options: ResponseOptions = {}, status?: number): Promise<ActionResponse> {
    const { notify, ...rest } = options;
    const text = __(message || "Error");

    const response: ActionResponse = {
      status: status || 500,
      code: rest.code || 'INTERNAL_ERROR',
      title: __(String(rest.title || 'Error')),
      message: text,
      ...rest,
    };

    if (notify !== false) {
      response.notify = {
        type: notify?.type || "error",
        message: notify?.message || text,
      };
    }

    return response;
  }
}