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
  /** The raw JSON body (set by the body parser; webhooks verify signatures over it). */
  rawBody?: Buffer;
  originalUrl?: string;
  ip?: string;
  hostname?: string;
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
  /** The Debugger's entry for this request (core/debug/collector.ts), when debugging is on. */
  __DEBUG__?: any;
  /** express-session's session, when a route mounts it. */
  session?: Record<string, any> & { destroy?(callback: (err?: unknown) => void): void };
}

/** A tenant this core serves, as the registry resolves it from the Host (core/server/tenant-registry.ts). */
export interface TenantEntry {
  name: string;
  // The registry always sets these; code that runs work for a tenant by name
  // (realtime checks, jobs) builds an entry with the name alone.
  domain?: string;
  status?: string;
  suspended?: boolean;
  restoredAt?: string | null;
  /** The web app a site domain renders (multi-site), when the Host is one of the tenant's websites. */
  webApp?: string | null;
}

/** What the request's AsyncLocalStorage holds (core/server/router/request-context.ts). */
export interface RequestStore {
  req?: LooparRequest;
  res?: LooparResponse;
  tenant?: TenantEntry;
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

/** A switch as stored: 0/1, or a boolean in definitions written by hand. */
type Flag = 0 | 1 | boolean;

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
  is_static: Flag;
  read_only: Flag;
  /** What its records are, for Clear data. */
  data_kind: 'config' | 'master' | 'transaction' | null;
  naming_series: string | null;
  is_audited: Flag;
  is_submittable: Flag;
  /**
   * A 1:1 extension of another entity (core/document/entity-extensions.ts):
   * its records are shown and saved inside the base record's form.
   */
  __EXTENDS__: { entity: string; field: string | null; label: string | null } | null;
  enable_history: Flag;
  enable_comments: Flag;
  require_login_to_comment: Flag;
  /** Column names the entity's table has. */
  __FIELDS__: string[];
  __FIELD_META__: Record<string, FieldMeta>;
  /** Names of its form_table fields (rows live in the child entity's table). */
  __FORM_TABLE_FIELDS__: string[];
  /** Names of the fields marked translatable. */
  __TRANSLATABLE__: string[];
  /** Stored computed fields: { field: formula }. */
  __FORMULAS__: Record<string, string>;
  /** Virtual fields: { field: formula | null }. */
  __VIRTUAL__: Record<string, string | null>;
  __FETCH_IF_EMPTY__: string[];
  /** Date fields of the entity's calendar view (core/global/calendar.ts), when it has them. */
  __CALENDAR__: Record<string, any> | null;
  __TREE__: Record<string, any> | null;
  __WRITE_POLICY__: Record<string, any>;
}

/** Runtime meta of a field (EntityRef.__FIELD_META__). */
export interface FieldMeta {
  element?: string;
  /** For connection / form_table: the linked entity. */
  options?: string;
  [prop: string]: any;
}

/** A tenant's sites/<name>/config.json, normalized (bin/tenant/tenant-builder.ts). */
export interface TenantConfig {
  name: string;
  domain: string;
  /** Extra websites of the tenant (multi-site): domain → web app it renders. */
  sites: Record<string, string>;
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

/** An entity's definition as a document is built from it: its JSON file, with its ref (documentManage). */
export interface DocumentEntity {
  name: string;
  /** The fields and layout, as JSON text. */
  doc_structure: string;
  module?: string;
  is_single?: number | boolean;
  is_virtual?: number | boolean;
  /** The entity that defines it (Entity, Page Builder…). */
  __ENTITY__?: string;
  __REF__: EntityRef;
  translations?: unknown;
  [prop: string]: any;
}

/** What documentManage hands a document's constructor. */
export interface DocumentProps {
  __ENTITY__: DocumentEntity;
  /** The record's name; empty for a new record. */
  __DOCUMENT_NAME__?: string;
  /** Field values the document is built with. */
  __DATA__: Record<string, any>;
  __IS_NEW__: boolean;
  __SPACING__?: { gap?: number | string; col_padding?: string };
  /** The stored row, for records loaded from the database (field write policy). */
  __ORIGINAL__?: Record<string, any> | null;
}

/** One node of a doc_structure: an element, its data and its children. */
export interface StructureNode {
  element: string;
  key?: string;
  data?: Record<string, any> & { name?: string; label?: string; options?: any };
  elements?: StructureNode[];
  [prop: string]: any;
}
