'use strict';
import { loopar } from '../../loopar.ts';

/** Page Builder page `/portal` opens (apps/loopar web module). */
const PORTAL_HOME = 'Portal Home';
import { fileManage } from "../../file-manage.ts";
import multer from "multer";
import { pageCacheMiddleware } from "../page-cache.ts";
import { RouterUtils } from './router-utils.ts';
import { merge } from 'es-toolkit/object';
import { Middleware } from "./middleware.ts";
import { requestContext } from './request-context.ts';
import { loadRegional } from '../i18n.ts';
import { noWebsitePage, noWebsiteStatus } from '../no-website-page.ts';
import { systemPolicy, uploadProblem } from '../../global/system-policy.ts';

/**
 * Collects every plain-method name defined anywhere on a controller's
 * prototype chain. Setters/getters and the constructor are intentionally
 * left out — setters (e.g. `document`, `action`, `name` on AuthController)
 * are the standard way properties from `params` get assigned via
 * `Object.assign(this, props)`, so filtering them would break the framework.
 *
 * Results are cached per-class because the prototype chain is static.
 */
const __prototypeMethodsCache = new WeakMap();

/**
 * Controller state the framework sets itself (not methods, so the scan
 * below misses them). A query param of the same name — a form prefilled with
 * `?client=CLI-0001`, a record field called `entry` — would otherwise
 * replace it: `client` / `entry` pick the client view that mounts the
 * response (CoreController.clientEntry), and the rest drive the response.
 * Still readable on `this.query`.
 */
const RESERVED_STATE = new Set(['entry', 'client', 'response', 'defaultAction', 'hasSidebar', 'defaultImporterFiles']);

function collectPrototypeMethods(cls) {
  if (!cls || typeof cls !== 'function') return new Set();
  const cached = __prototypeMethodsCache.get(cls);
  if (cached) return cached;

  const methods = new Set();
  let proto = cls.prototype;
  while (proto && proto !== Object.prototype) {
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === 'constructor') continue;
      const descriptor = Object.getOwnPropertyDescriptor(proto, name);
      if (descriptor && typeof descriptor.value === 'function') {
        methods.add(name);
      }
    }
    proto = Object.getPrototypeOf(proto);
  }

  __prototypeMethodsCache.set(cls, methods);
  return methods;
}

/**
 * Server router — pipeline order + controller dispatch.
 *
 * The pipeline STEPS and the response primitives (render/renderAjax/
 * redirect/throw) live in `Middleware` (the base class); this class owns
 * exactly two things:
 *   1. `route()` — the order in which the steps run.
 *   2. `makeController` / `executeController` — resolving the Document
 *      ref and executing the controller action (the hook the base
 *      pipeline expects).
 */
export default class Router extends Middleware {
  /** multer: parses a multipart request's files into req.files. */
  declare uploader: (req: unknown, res: unknown, callback: (err?: unknown) => void) => void;

  constructor(options?: Record<string, unknown>) {
    super(options);

    // memoryStorage() with NO limits meant multer buffered files of arbitrary
    // size straight into RAM — in the single-core model one 2 GB upload takes
    // down the process that serves EVERY tenant. Cap file size, file count and
    // non-file field size. Generous enough for real uploads, bounded enough to
    // stop a memory-exhaustion DoS.
    this.uploader = multer({
      storage: multer.memoryStorage(),
      limits: {
        fileSize: 50 * 1024 * 1024,   // 50 MB per file
        files: 20,                    // at most 20 files per request
        fieldSize: 10 * 1024 * 1024,  // 10 MB per non-file field
      },
    }).any();
  }

  route() {
    this.server.use(
      this.setupAssetMiddleware(),
      this.setupNotFoundSourceMiddleware(),
      this.setupRouteMiddleware(),
      this.setupLanguageMiddleware(),
      this.setupSiteDeskMiddleware(),
      this.setupBuildParamsMiddleware(),
      this.setupSystemMiddleware(),
      this.setupRateLimitMiddleware(),
      this.setupWorkspaceMiddleware(),
      // Anonymous website pages answered from memory (core/server/page-cache.ts).
      pageCacheMiddleware(),
      this.setupControllerMiddleware(),
      this.setupFinalMiddleware()
    );

    this.server.use(this.setupErrorMiddleware());
  }

  /** Answer of a public page when the workspace has no website (see no-website-page.js). */
  noWebsite(req, res) {
    let signedIn = false;
    try { signedIn = !!loopar.auth?.user?.(); } catch { signedIn = false; }
    if (signedIn) return this.redirect(req, res, "/desk");

    return res.status(noWebsiteStatus(req._parsedUrl?.pathname))
      .set("Content-Type", "text/html")
      .set("Cache-Control", "no-store")
      .send(noWebsitePage({ host: req.hostname }));
  }

  /**
   * Creates and executes controller
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   */
  async makeController(req, res, next) {
    const params = req.__params__;
    // The Company's zone, currency…: what wall times and formats are read in (cached).
    await loadRegional();

    const setDocument = (validate=true) => {
      if (RouterUtils.workspaceServesWebPages(req.__WORKSPACE_NAME__)) {
        const webApp = loopar.webApp;
        if (!webApp?.name) {
          return loopar.throw({
            code: 404,
            message: "The web app has not yet been set up in System Settings."
          });
        }
        
        const requestedLink = params.document ?? webApp.menu_items?.[0]?.link;
        const menu = RouterUtils.RouteParsing.findWebAppMenu(requestedLink, loopar);

        if (menu) {
          params.document = menu.page;
        }else if (validate){
          return loopar.throw({ code: 404, message: "Page not found" });
        }
        
      }
    }

    if (req.__ROUTE_MODE__ === "rpc") {
      setDocument(false);
      if (!params.document || !params.action) {
        return loopar.throw({
          code: 404,
          message: `Invalid RPC route "${req._parsedUrl.pathname}" — expected /{Document}/{action}.`
        });
      }
    } else {
      // A workspace without a website is not an error: its public pages say
      // so and lead to the desk (straight there for whoever is signed in).
      if (req.method === "GET" && RouterUtils.workspaceServesWebPages(req.__WORKSPACE_NAME__) && !loopar.webApp?.name) {
        return this.noWebsite(req, res);
      }
      RouterUtils.setDefaultParams(params, req.__WORKSPACE_NAME__, {
        portalHome: loopar.getRef(PORTAL_HOME) ? PORTAL_HOME : null,
      });
      setDocument();
    }

    const ref = loopar.getRef(loopar.utils.Capitalize(params.document));

    if (!ref) {
      loopar.throw({
        code: 404,
        message: `Document ${params.document} not found.`
      });
    }

    // Child entities (form_table rows) have no controller: they are read and
    // written only through their parent document. Refuse any direct route,
    // Administrator included, before trying to resolve a controller file.
    if (ref.is_child) {
      loopar.throw({
        code: 404,
        message: `Document ${ref.__NAME__} not found.`
      });
    }

    params.document = ref.__NAME__;

    return await this.executeController(req, res, next, params, ref);
  }

  /**
   * Executes controller logic
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   * @param {Object} params - Request parameters
   * @param {Object} ref - Document reference
   */
  async executeController(req, res, next, params, ref) {
    const makeController = async (query, body) => {
      const parsedQuery = RouterUtils.parseQuery(query);

      const C = await fileManage.importClass(
        loopar.makePath(ref.__ROOT__, `${params.document}Controller`)
      );
      // A document whose files are missing (not installed, or a name that does
      // not map to its folder) is not found, instead of failing deeper.
      if (typeof C !== 'function') {
        loopar.throw({ code: 404, message: `Document ${params.document} not found.` });
      }

      const data = RouterUtils.prepareFileData(body, req.files);

      // List state (filters + page) travels in the URL query, read through
      // document/list-state.js — nothing is persisted per user.

      // Filter parsedQuery to avoid shadowing controller methods. A URL like
      // `?redirect=/desk` would otherwise assign `this.redirect = "/desk"` and
      // clobber the `CoreController.redirect()` method that actions rely on.
      // The full raw query is still available on `this.query` so callers can
      // read `this.query.redirect` when they need the URL value.
      const reservedNames = collectPrototypeMethods(C);
      const safeSpreadQuery = {};
      for (const [k, v] of Object.entries(parsedQuery)) {
        if (!reservedNames.has(k) && !RESERVED_STATE.has(k)) safeSpreadQuery[k] = v;
      }

      // Route params win over the query: a list filtered by a field named
      // `document`, `action` or `name` (`/desk/Comment/list?document=Invoice`,
      // a module page `/desk/Core?name=user`) must not retarget the controller.
      const Controller = new C({
        ...safeSpreadQuery,
        ...Object.fromEntries(Object.entries(params).filter(([, v]) => v != null)),
        query: parsedQuery,
        data,
        body: data,
        __REQ_FILES__: req.files,
        enabledActions: C.enabledActions,
        freeActions: C.freeActions,
        __WORKSPACE__: req.__WORKSPACE_NAME__
      });

      const action = params.action?.length > 0 ? params.action : Controller.defaultAction;
      Controller.action = action;
      // Record-level scope (auth/record-scope.ts) reads the request's
      // controller to narrow lists of the requested document to the user's own.
      req.__CONTROLLER__ = Controller;

      const result = await Controller.sendAction(action) || {};

      if (result) {
        // Terminal payloads (redirect / raw HTML from `CoreController.html()`)
        // must stay top-level: the controller middleware inspects
        // `req.__WORKSPACE__` directly — merging them under `Document`
        // would bury the marker and fall through to the workspace SSR.
        if (RouterUtils.isAjaxRequest(req) || (typeof result == "object" && (result.redirect || result.__RAW_HTML__))) {
          req.__WORKSPACE__ = result;
        } else {
          req.__WORKSPACE__ = merge(
            req.__WORKSPACE__ || {},
            {
              Document: merge(
                result,
                {
                  meta: {
                    module: ref?.module
                  }
                }
              )
            }
          );
        }
      }
    };

    const contentType = req.headers['content-type'];
    const isMultipart = RouterUtils.isMultipartFormData(contentType);

    if (isMultipart) {
      // Multer's callback breaks the AsyncLocalStorage chain, so we re-enter
      // the context below. Capture the CURRENT store first (while it's still
      // live) so the re-run preserves everything it carried — notably the
      // resolved tenant — instead of rebuilding a partial {req,res} store.
      const parentContext = requestContext.getStore() || {};

      return new Promise((resolve, reject) => {
        this.uploader(req, res, async err => {
          if (err) {
            reject(err);
            return;
          }

          try {
            requestContext.run({ ...parentContext, req, res }, async () => {
              try {
                // System Settings → Files: size and types this workspace accepts.
                const policy = await systemPolicy();
                for (const file of (req.files || [])) {
                  const problem = uploadProblem(file, policy);
                  if (problem) loopar.throw({ code: 413, title: "File not accepted", message: problem });
                }
                resolve(await makeController(req.query, req.body));
              } catch (controllerErr) {
                reject(controllerErr);
              }
            });
          } catch (controllerErr) {
            reject(controllerErr);
          }
        });
      });
    }

    return await makeController(req.query, req.body);
  }
}