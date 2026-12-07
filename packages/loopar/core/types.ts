/**
 * Shapes shared by the server side of the framework. Types only: erased at
 * runtime.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

/** Options of an HTTP cookie (Express' res.cookie). */
export interface CookieOptions {
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'lax' | 'strict' | 'none' | boolean;
  path?: string;
  domain?: string;
}

/** An Express request with what Loopar's router and middleware attach to it. */
export interface LooparRequest extends IncomingMessage {
  // Express
  body?: any;
  query?: Record<string, any>;
  params?: Record<string, string>;
  cookies?: Record<string, string>;
  originalUrl?: string;
  ip?: string;
  protocol?: string;
  secure?: boolean;
  get?(header: string): string | undefined;
  files?: unknown;
  _parsedUrl?: { pathname: string; search?: string | null; query?: string | null; href?: string };
  // Loopar
  /** Workspace of the request: desk, web, auth, api, portal… */
  __WORKSPACE_NAME__?: string;
  /** The workspace's render payload (set by the workspace middleware). */
  __WORKSPACE__?: any;
  /** 'rpc' for workspace-less /{Document}/{action} calls. */
  __ROUTE_MODE__?: string;
  __LANGUAGE__?: string;
  /** Route params (document, action, name…) built by the router. */
  __params__?: Record<string, any>;
  __IS_AJAX__?: boolean;
  /** The request's WorkspaceController. */
  __APP__?: any;
  /** The controller running the request's action. */
  __CONTROLLER__?: any;
  /** Memo of the signed-in user's name for this request. */
  __authUserName__?: string | null;
}

/** An Express response (the members the framework uses). */
export interface LooparResponse extends ServerResponse {
  cookie(name: string, value: string, options?: CookieOptions): this;
  clearCookie(name: string, options?: CookieOptions): this;
  redirect(status: number, url: string): void;
  redirect(url: string): void;
  status(code: number): this;
  send(body?: unknown): this;
  json(body?: unknown): this;
  set(field: string, value?: string | string[]): this;
  sendFile?(path: string, options?: unknown, callback?: (err?: Error) => void): void;
  download?(path: string, filename?: string, callback?: (err?: Error) => void): void;
}

/** Signed-in session (the JWT payload Auth issues). */
export interface SessionUser {
  name: string;
  email?: string;
  avatar?: string;
  profile_picture?: string;
  user_type?: string;
  mfa?: boolean;
  remember?: boolean;
  tenant?: string;
  csrfToken?: string;
  disabled?: boolean | number;
  exp?: number;
  iat?: number;
}

type Flag = 0 | 1;

/**
 * What the framework knows of an entity at runtime (loopar.getRef): built
 * from its JSON by Builder.buildRefs.
 */
export interface EntityRef {
  id: number | string;
  __NAME__: string;
  __APP__: string;
  __APP_KEY__: string;
  /** The entity's entity: Entity, Page, Form, Builder types… */
  __ENTITY__: string;
  /** Folder of the entity (model, controller, client views). */
  __ROOT__: string;
  __MODULE__: string;
  __TYPE__: string;
  is_single: Flag;
  is_builder: Flag;
  is_child: Flag;
  is_virtual: Flag;
  read_only: Flag;
  /** What its records are, for Clear data. */
  data_kind: 'config' | 'master' | 'transaction' | null;
  naming_series: string | null;
  is_audited: Flag;
  is_submittable: Flag;
  enable_history: Flag;
  enable_comments: Flag;
  require_login_to_comment: Flag;
  /** Column names the entity's table has. */
  __FIELDS__: string[];
  __FIELD_META__: Record<string, FieldMeta>;
  /** Names of its form_table fields (rows live in the child entity's table). */
  __FORM_TABLE_FIELDS__: string[];
  __TRANSLATABLE__: unknown;
  /** Stored computed fields: { field: formula }. */
  __FORMULAS__: Record<string, string>;
  /** Virtual fields: { field: formula | null }. */
  __VIRTUAL__: Record<string, string | null>;
  __FETCH_IF_EMPTY__: Record<string, string>;
  __CALENDAR__: unknown;
  __TREE__: unknown;
  __WRITE_POLICY__: Record<string, any>;
}

/** Runtime meta of a field (EntityRef.__FIELD_META__). */
export interface FieldMeta {
  element?: string;
  /** For connection / form_table: the linked entity. */
  options?: string;
  [prop: string]: any;
}

/** A tenant's sites/<name>/config.json, normalized (bin/tenant/tenant-builder.js). */
export interface TenantConfig {
  name: string;
  domain: string;
  /** Extra websites of the tenant (multi-site). */
  sites: Array<Record<string, any>>;
  redirects: Record<string, string>;
  status: string;
  online: boolean;
  /** May operate every other tenant (Tenant Manager, provisioning). */
  controlPlane: boolean;
  templateHost: boolean;
  jwtSecret: string | null;
  secretKey: string | null;
  installToken: string | null;
  cloud: { customerEmail?: string; verifierUrl?: string; verifierToken?: string; [key: string]: unknown };
  restoredAt: string | null;
  /** Caps of the workspace. */
  limits: { users?: number | string; domain_suffix?: string; [key: string]: unknown };
  integrity: string;
  mail: Record<string, any>;
  [key: string]: unknown;
}
