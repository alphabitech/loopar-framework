import { loopar, PermissionManager, CREATED_BY_COLUMN } from "loopar";
import { SCOPE, isReadOnlyWrite } from "./PermissionManager.ts";
import { isOperatorToolHidden, isSourceLockedAction, sourceLockedMessage } from "./source-lock.ts";
import { portalIdentity, portalCondition, isPortalRecord, portalFieldOf } from "./portal-scope.ts";
import { validateCsrfToken } from './csrf.ts';
import { permissionActionOf } from './permission-aliases.ts';
import { workspaceCapabilities, workspaceRequiresAuth, getWorkspaceName, workspaceServesWebPages } from "../global/router-utils.ts";
import type { LooparRequest, LooparResponse, SessionUser } from "../types.ts";

/**
 * What the router hands every controller (constructor props): the request,
 * its route params (document, action, name), its data, and the query
 * params, which also land on the controller as properties (`this.q`,
 * `this.page`…) unless they would shadow a method.
 */
export interface ControllerProps {
  req?: LooparRequest;
  res?: LooparResponse;
  method?: string;
  document?: string;
  action?: string;
  name?: string;
  query?: Record<string, any>;
  data?: Record<string, any>;
  body?: Record<string, any>;
  [param: string]: unknown;
}

export default class AuthController {
  declare req: LooparRequest;
  declare res: LooparResponse;
  /** HTTP method of the request. */
  declare method: string;
  /** Request data (form fields / JSON body, files resolved). */
  declare data: Record<string, any>;
  declare body: Record<string, any>;
  /** Actions that skip the permission check (static `freeActions` of the class). */
  declare freeActions?: string[];
  /** Workspace of the request (desk, web, portal…). */
  declare workspace?: string;
  /** The parsed request URL. */
  declare dictUrl?: { pathname: string; search?: string | null; query?: string | null };
  declare pathname?: string;

  async validateCsrf() {
    if (this.method === 'GET') return true;

    if (this.#isPublicAction(this.req.__WORKSPACE_NAME__)) return true;

    if (this.#isRpc) {
      if (!validateCsrfToken(this.req)) {
        loopar.throw('Invalid CSRF token', '/auth/login');
      }
      return true;
    }

    const workspace = this.req.__WORKSPACE_NAME__;
    if (!workspaceCapabilities(workspace).enforceCsrf) return true;

    if (!validateCsrfToken(this.req)) {
      loopar.throw('Invalid CSRF token', '/auth/login');
    }

    return true;
  }

  /** RPC mode: workspace-less /{Document}/{action} routed by middleware. */
  get #isRpc() {
    return this.req?.__ROUTE_MODE__ === 'rpc';
  }

  #isPublicAction(workspace){
    // Navigating to a web page (on the site or a kiosk) is public; its actions are not.
    if (workspaceServesWebPages(workspace) && !this.#isRpc) return true;
    const method = this[`publicAction${loopar.utils.Capitalize(this.action)}`];
    if(method && typeof method == "function" && !this.isRevokedPublicAction(this.action)) return true;

    return false;
  }

  // ---- Revocable public actions ---------------------------------------------
  // "Public" means "a publicAction<X> method exists" — and methods are
  // inherited, so a subclass exposes every public action of its parents.
  // A controller can withdraw some of them (statically or depending on
  // state): a revoked action is neither public (auth + CSRF apply) nor
  // dispatched to publicAction<X>; it resolves to action<X> if the class
  // defines one, otherwise it is a plain 404 like any missing action.

  /** Static, inherited list: `static revokedPublicActions = ['connect']`. */
  static revokedPublicActions: string[] = [];

  /** Override for state-dependent revocation (call super and extend). */
  revokedPublicActions(): string[] {
    return (this.constructor as typeof AuthController).revokedPublicActions || [];
  }

  isRevokedPublicAction(action: unknown) {
    const a = String(action ?? '').toLowerCase();
    return this.revokedPublicActions().some((r) => String(r).toLowerCase() === a);
  }

  #document: string | null = null;
  #action: string | null = null;
  #name: string | null = null;
  #query: Record<string, any> = {}

  constructor(props: ControllerProps = {}) {
    Object.assign(this, props);
  }

  set document(document) {this.#document = document}
  get document(): string | null {return this.#document}
  set query(query){this.#query = query}
  get query(): Record<string, any> {return this.#query || {}}
  set action(action){this.#action = action}
  get action(): string | null {return this.#action};
  set name(name){this.#name = name};
  get name(): string | null { return this.#name}

  /** Does the request carry data (a save, not opening a form)? */
  hasData() {
    return Object.keys(this.data || {}).length > 0;
  }

  /** Does this controller define `method`? */
  #defines(method: string) {
    return typeof (this as unknown as Record<string, unknown>)[method] === 'function';
  }

  // ---- Ownership (record-level scope) --------------------------------------
  // A grant carries a scope: 'all' (default) or 'own'. Ownership never grants
  // access on its own — the action grant comes first, 'own' only narrows it to
  // the records the user owns. Evaluated ONLY for the request's own
  // (document, action, name); documents a controller loads internally are
  // never gated here (Invoice.update reading Materials is not a Material
  // request). Lists are narrowed by `ownerFilters()` in BaseController.

  /** Column that identifies the owner. Override per entity. */
  static ownerField: string = CREATED_BY_COLUMN;

  /**
   * Actions of this controller authorized with the grant of another one
   * (keys in lower case), on top of the framework's (permission-aliases.js):
   * e.g. `static permissionAliases = { layers: 'list' }` — the data a view
   * of the list needs is read with `list`. Like those, never granted alone.
   */
  static permissionAliases: Record<string, string> = {};

  /** The action whose grant authorizes this request's action. */
  permissionAction(action = this.action): string {
    const own = (this.constructor as typeof AuthController).permissionAliases || {};
    return own[String(action ?? '').toLowerCase()] || permissionActionOf(action);
  }

  get ownerField(): string {
    return (this.constructor as typeof AuthController).ownerField || CREATED_BY_COLUMN;
  }

  /** Effective scope for this request: 'all' | 'own' | 'portal' | null. */
  ownerScope(user = loopar.auth.user()) {
    return PermissionManager.scope(this.document, this.permissionAction(), user);
  }

  /** Filter to narrow a list to the user's records. Override for compound rules (may be async). */
  async ownerCondition(user = loopar.auth.user()) {
    return { [this.ownerField]: user ?? '__nobody__' };
  }

  /**
   * Narrowing filter for the request's scope: `ownerCondition()` for 'own',
   * `portalCondition()` for 'portal', null for 'all'.
   */
  async ownerFilters(user = loopar.auth.user()) {
    const scope = this.ownerScope(user);
    if (scope === SCOPE.OWN) return await this.ownerCondition(user);
    if (scope === SCOPE.PORTAL) return await this.portalCondition(user);
    return null;
  }

  // ---- Portal scope ---------------------------------------------------------
  // A grant with scope 'portal' reaches only the records of the subjects the
  // portal user belongs to (auth/portal-scope.ts; an installed app provides
  // what a subject is). The record says whose it is through `portalField`.

  /** Column that links a record to its subject. Null: the provider's field. Override per entity. */
  static portalField: string | null = null;

  get portalField(): string | null {
    return (this.constructor as typeof AuthController).portalField || null;
  }

  /** Filter to narrow a list to the user's subjects. Override for compound rules. */
  async portalCondition(user = loopar.auth.user()) {
    return portalCondition(this.document, await portalIdentity(user), this.portalField);
  }

  /**
   * Does record `name` belong to one of the user's subjects? Override for
   * compound rules. Null when the record doesn't exist.
   */
  async isPortalRecord(name: string, user = loopar.auth.user()) {
    return await isPortalRecord(this.document, name, await portalIdentity(user), this.portalField);
  }

  /**
   * Is `user` the owner of record `name`? Override for compound rules.
   * Returns null when the record doesn't exist so the action can 404 as usual.
   */
  async isOwner(name: string, user = loopar.auth.user()): Promise<boolean | null> {
    const row = await loopar.db.getRow(this.document, name, [this.ownerField]);
    if (!row) return null;
    const owner = row[this.ownerField];
    return owner != null && owner === user;
  }

  /** Record names targeted by this request (single `name`, or bulk `names`). */
  #targetNames(): string[] {
    if (this.name) return [this.name];
    const raw = this.body?.names ?? this.data?.names;
    if (Array.isArray(raw)) return raw;
    if (loopar.utils.isJSON(raw)) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
    return [];
  }

  async #assertOwnership(user: SessionUser) {
    for (const name of this.#targetNames()) {
      const owns = await this.isOwner(name, user.name);
      if (owns === false) {
        loopar.throw({
          code: 403,
          message: 'You do not have permission over this record',
        });
      }
    }
  }

  async #assertPortal(user: SessionUser) {
    for (const name of this.#targetNames()) {
      if (await this.isPortalRecord(name, user.name) === false) {
        loopar.throw({ code: 403, message: 'You do not have permission over this record' });
      }
    }

    // A write may not point a record at somebody else's subject.
    const field = await portalFieldOf(this.document, this.portalField);
    const method = String(this.method || 'GET').toUpperCase();
    if (field === 'name' || method === 'GET' || method === 'HEAD') return;
    const sent = this.body?.[field] ?? this.data?.[field];
    if (sent == null || sent === '') return;
    const { subjects } = await portalIdentity(user.name);
    if (!subjects.includes(sent)) {
      loopar.throw({ code: 403, message: 'You do not have permission over this account' });
    }
  }

  /** `update` with no data: opening the record's form, not saving it. */
  #isOpeningToEdit() {
    return String(this.action).toLowerCase() === 'update' && !this.hasData() && this.#defines('actionView');
  }

  /** A plain GET of `update` (opening the record, not saving it). */
  #canDowngradeToView() {
    return String(this.action).toLowerCase() === 'update'
      && String(this.method || 'GET').toUpperCase() === 'GET'
      && this.#defines('actionView');
  }

  async isAuthorized(user: SessionUser) {
    // Before what follows: opening it to edit doesn't show it read-only either.
    if (isOperatorToolHidden(this.document)) {
      loopar.throw({ code: 404, message: `${this.document} is not available in this workspace.` });
    }

    // App source in production (entities, builders, App, Module): no one
    // changes it from the desk, the Administrator included. Opening a record
    // to edit shows it read-only; any other write is refused.
    if (isSourceLockedAction(this.document, this.action)) {
      if (!this.#isOpeningToEdit()) {
        loopar.throw({ code: 403, message: sourceLockedMessage(this.document, this.action) });
      }
      this.action = 'view';
    }

    // Read-only entities: records come from the app's flows. Opening one to
    // edit shows it read-only; creating or saving one by hand is refused.
    if (isReadOnlyWrite(this.document, this.action)) {
      if (!this.#isOpeningToEdit()) {
        loopar.throw({ code: 403, message: `${this.document} records are written by the app, not by hand.` });
      }
      this.action = 'view';
    }

    if (user.name === 'Administrator') return true;
    // Permission checks are sync and read the cache: a user whose entry was
    // dropped (role removed, user renamed, backup restored) is read again here
    // instead of appearing to hold nothing.
    await PermissionManager.ensureLoaded(user.name);
    const workspace = this.req.__WORKSPACE_NAME__;

    if (this.#isPublicAction(workspace)) return true;

    if ((this.freeActions || []).includes(this.action)) return true;

    const permissionAction = this.permissionAction();

    let scope = PermissionManager.scope(
      this.document,
      permissionAction,
      user.name,
    );

    if(this.document == "Module"){
      // Opening a module (`Module/view?name=x`) is allowed when the user can
      // reach any document in it (or has `Module:x view` / `Module:<action>`).
      const isViewLike = ['view', 'list'].includes(String(this.action).toLowerCase());
      scope = (isViewLike && this.name && PermissionManager.canAccessModule(this.name, user.name))
        ? SCOPE.ALL
        : PermissionManager.scope("Module", permissionAction, user.name);
    }

    // Opening a record to edit without the update permission: show it
    // read-only (`view`) when the user may see it, instead of refusing.
    if (!scope && this.#canDowngradeToView()) {
      const viewScope = PermissionManager.scope(this.document, 'view', user.name);
      if (viewScope) {
        this.action = 'view';
        scope = viewScope;
      }
    }

    if (!scope) {
      loopar.throw(
        'You do not have permission to perform this action'
      );
    }

    if (scope === SCOPE.OWN) {
      await this.#assertOwnership(user);
    } else if (scope === SCOPE.PORTAL) {
      await this.#assertPortal(user);
    }

    return true;
  }

  async #award() {
    const action = this.action;
    const workspace = this.req.__WORKSPACE_NAME__;

    const cap = workspaceCapabilities(workspace);

    const isApi = workspace === 'api';
    const resolve = (message: string, url?: string | null) => loopar.throw(
      message,
      isApi ? null : (url || '/auth/login')
    );

    if (this.#isRpc) {
      if (this.#isPublicAction(workspace)) return true;

      const user = await loopar.auth.award();
      if (!user) return resolve('You must be logged in to perform this action');

      if (user.name !== 'Administrator' && user.disabled) {
        return resolve('Not permitted');
      }

      if (cap.blockWebUsers && user.user_type === 'Web') {
        return resolve('This account does not have desk access');
      }

      return await this.isAuthorized(user);
    }

    // Fully public surfaces (web, loopar): no auth gate at all (navigation).
    if (cap.public) return true;

    const AUTH_FORM_ACTIONS = ['login', 'register', 'recoveryuser', 'recoverypassword', 'recoverypasswordrequest'];
    if (
      cap.isAuth &&
      this.method === 'GET' &&
      AUTH_FORM_ACTIONS.includes(String(action).toLowerCase())
    ) {
      const current = await loopar.auth.award();
      if (current?.name) {
        const webLanding = process.env.WEB_LANDING || '/';
        return resolve('You are already logged in', current.user_type === 'Web' ? webLanding : '/desk');
      }
    }

    if (this.#isPublicAction(workspace)) return true;

    const user = await loopar.auth.award();

    if (user) {
      const webLanding = process.env.WEB_LANDING || '/';

      if (cap.isAuth && action !== 'logout') {
        const dest = user.user_type === 'Web' ? webLanding : '/desk';
        return resolve('You are already logged in, refresh this page', dest);
      }

      if (user.name !== 'Administrator' && user.disabled) {
        return resolve('Not permitted');
      }

      if (cap.blockWebUsers && user.user_type === 'Web') {
        return resolve('This account does not have desk access', webLanding);
      }

      return await this.isAuthorized(user);
    }

    if (cap.isAuth) return true;
    if (cap.requiresAuth) {
      // On a full-page GET the requested URL IS the page the user was on —
      // carry it as ?redirect=. On AJAX `originalUrl` is the fetch/RPC url,
      // not the page: the client appends its own location instead.
      let url = '/auth/login';
      if (String(this.method).toUpperCase() === 'GET') {
        const back = this.req?.originalUrl || '';
        if (back && workspaceRequiresAuth(getWorkspaceName(back))) {
          url += `?redirect=${encodeURIComponent(back)}`;
        }
      }
      return resolve('You must be logged in to access this page', url);
    }

    return resolve('You must be logged in to access this page');
  }

  static GET_UNSAFE_ACTIONS = new Set(['delete', 'bulkdelete', 'changeprotected']);

  /** Actions of this controller that change state: refused over GET, like GET_UNSAFE_ACTIONS. */
  static postOnlyActions: string[] = [];

  /**
   * On GET/HEAD, block the state-changing actions above. This closes the
   * CSRF-via-GET hole on BOTH channels (navigation `/desk/...` and the RPC
   * `/api/...` surface reach `validateCsrf`, which exempts GET) without
   * blocking page renders reached on a GET reload.
   */
  #assertGetSafety() {
    const method = String(this.method || '').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return;

    const action = String(this.action || '').toLowerCase();
    const postOnly = ((this.constructor as typeof AuthController).postOnlyActions || []).map(a => String(a).toLowerCase());
    if (!AuthController.GET_UNSAFE_ACTIONS.has(action) && !postOnly.includes(action)) return;

    loopar.throw({
      code: 404,
      message: `Action "${this.action}" is not available over GET \u2014 mutations must use loopar.call (POST).`,
    });
  }

  async beforeAction(): Promise<boolean | void> {
    this.#assertGetSafety();
    return await this.#award() && await this.validateCsrf();
  }
}