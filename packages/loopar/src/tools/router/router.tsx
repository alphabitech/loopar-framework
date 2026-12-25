import HTTP from '@@tools/router/http';
import { getWorkspaceName, leavesWorkspace, VALID_WORKSPACES } from '@global/router-utils';
import { navTrace } from './nav-trace.ts';

export default class Router extends HTTP {
  /**
   * THE method — RPC in the literal sense (Remote Procedure Call): invoke
   * a controller action as if it were a local function.
   *
   * call("User", "update", { body })  →  POST /User/update
   *
   * @param {string} Document - Entity/controller name.
   * @param {string} action - Controller action to execute.
   * @param {Object} [options] - { body, query, success, error, always, freeze }
   * @returns {Promise} Resolves with the controller response (promise mode
   *   when no success/error/always callback is provided).
   */
  call(Document?, action?, options: Record<string, any> = {}): Promise<any> {
    const { success, error, always } = options;

    if(!Document) {
      const workspace = this.workspace;
      const url = window.location.pathname;

      Document = url.split('/')[workspace === "web" ? 1 : 2];
    }

    const sendArgs = {
      ...options,
      method: "POST",
      action: `/${Document}/${action}`,
    };

    if (success || error || always) {
      return this.send(sendArgs);
    }

    return new Promise((resolve, reject) => {
      this.send({ ...sendArgs, success: resolve, error: reject });
    });
  }

  /**
   * Real navigation fetch — the ONLY request that names a workspace, and it
   * does so as a parameter (`?workspace=`), never as a URL segment. Used by
   * the workspace provider to ask the server for the meta of whatever was
   * navigated to (the URL posted is the browser's current path).
   *
   * @param {string} path - The navigated pathname (as shown in the browser).
   * @param {Object} [options] - { workspace, query, success, error, always, freeze }
   */
  fetchDocument(path?, options: Record<string, any> = {}) {
    const { workspace, query = {}, ...rest } = options;

    return this.send({
      method: "POST",
      action: path,
      query: { ...query, workspace: workspace || this.workspace },
      ...rest,
    });
  }
  #navigate = null;
  #workspace = null;
  #user = null;

  /** Injected by <RouterBridge/> when mounted. */
  _bindRouter({ navigate }: Record<string, any>) {
    this.#navigate = navigate;
  }

  _unbindRouter() {
    this.#navigate = null;
  }

  /** Injected by <WorkspaceProvider/> — the active workspace name. */
  _bindWorkspace(workspace?) {
    this.#workspace = workspace || null;
  }

  /** Injected by <WorkspaceProvider/> — the reactive session user. */
  _bindSession(user?) {
    this.#user = user || null;
  }

  /**
   * Active workspace name. Prefers the provider-bound value; falls back to
   * the URL (client) or "web" (SSR) before the provider mounts.
   */
  get workspace() {
    if (this.#workspace) return this.#workspace;
    if (typeof window === "undefined") return "web";
    return getWorkspaceName(window.location.pathname);
  }

  /**
   * Navigates to a route using react-router (a full load when it belongs to
   * another workspace).
   * @param {string} to - Absolute or relative path to the active workspace.
   * @param {{ replace?: boolean, state?: any }} [options]
   */
  navigate(to?, options: Record<string, any> = {}) {
    const target = this.#resolveUrl(to);
    navTrace('navigate', { to: target, ...(target !== to ? { requested: to } : {}), router: !!this.#navigate });

    // Another workspace is another page: loaded whole, without going through the
    // router (it would leave an entry of that workspace in this page's history).
    if (typeof window !== 'undefined' && leavesWorkspace(target, this.workspace)) {
      if (options.replace) window.location.replace(target);
      else window.location.assign(target);
      return;
    }

    if (this.#navigate) {
      this.#navigate(target, options);
      return;
    }

    if (typeof window !== 'undefined') {
      window.location.assign(target);
    }
  }

  #resolveUrl(route?) {
    if (typeof route !== 'string') return route;

    // In the portal, desk routes are served by the portal (a Web user never
    // enters the desk): shared document code navigating to /desk/… stays here.
    if (this.workspace === 'portal' && /^\/desk(\/|$|\?)/.test(route)) {
      route = route.replace(/^\/desk/, '/portal');
    }

    if (!route.startsWith('/')) {
      if (typeof window === 'undefined') return route;
      const currentPath = window.location.pathname;
      const lastSlash = currentPath.lastIndexOf('/');
      const parent = lastSlash >= 0 ? currentPath.slice(0, lastSlash + 1) : '/';
      return parent + route;
    }

    // A route that already names its workspace (/auth/login, /portal/…,
    // /desk/…) is final, whatever the client thinks of the session: the
    // server decides. Prefixing it from a stale session turned an expired
    // session's /auth/login into /desk/auth/login, which bounced back to
    // login with one more nested `redirect=` on every round.
    const head = route.split(/[/?#]/)[1]?.toLowerCase();
    if (VALID_WORKSPACES.includes(head)) return route;

    // Workspace-relative routes ("/Entity/list") stay inside the desk.
    return this.workspace === "desk" ? `/desk${route}` : route;
  }

  isLoggedIn() {
    return !!(this.user && this.user.name);
  }

  get user() {
    // Provider-bound session (reactive: login modal / logout update it via
    // _bindSession). Unbound → guest ({}).
    return this.#user || {};
  }
}

export function createRouter() {
  return Object.freeze(new Router());
}
