/**
 * Shapes shared by the server side of the framework. Types only: erased at
 * runtime.
 */

/** Options of an HTTP cookie (res.cookie; maxAge in milliseconds). */
export interface CookieOptions {
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'lax' | 'strict' | 'none' | boolean;
  path?: string;
  domain?: string;
}

/** An HTTP request as the pipeline hands it over (core/server/http/request.ts). */
import type { HttpRequest as LooparRequest } from './server/http/request.ts';
export type { LooparRequest };
export type { UploadedFile } from './server/http/request.ts';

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
  /** Who acts on this tenant from another one (the control plane): it has no session here. */
  operator?: { tenant: string; user: string | null };
}


/** An HTTP response as the pipeline builds it (core/server/http/response.ts). */
import type { HttpResponse as LooparResponse } from './server/http/response.ts';
export type { LooparResponse };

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
  /** Only a table: no controller, no form, no grants. Its records are another entity's, or code's, to read and write. */
  is_storage: Flag;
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
  __GENERATES__?: string | null;
  __SHARE__?: string[] | null;
  __EXTENDS__: { entity: string; field: string | null; label: string | null; list?: 'all' | 'extended'; first?: 'base' | 'own' } | null;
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
  limits: { users?: number | string; storage_gb?: number | string; domain_suffix?: string; [key: string]: unknown };
  integrity: string;
  mail: Record<string, any>;
  /** Who runs the workspace for its owner (null: nobody else). */
  managedBy: { name: string; url: string } | null;
  /** Storage lent by a control plane (core/global/storage/inherited.ts). */
  storage: { tenant: string; entity: string; folder: string } | null;
  /** The control plane that lends it its AI (apps/loopar/modules/ai/ai-included.ts). */
  ai: { tenant: string } | null;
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
