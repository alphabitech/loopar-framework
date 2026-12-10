import { GlobalEnvironment } from '../global/element-definition.ts';
import path from "pathe";
import crypto from "crypto-js";
import * as lucideIcons from 'lucide-react';
import * as simpleIcons from 'simple-icons';

import { fileManage } from "../file-manage.ts";

/**
 * The framework's own apps, always served: `core` (packages/loopar/apps —
 * system pages, forms, controllers) and `loopar` (apps/loopar — the framework
 * entities: Entity, User, App, Document History…). Without `loopar`'s refs a
 * tenant can't even be installed: the Installer reads Entity's ref first.
 */
const FRAMEWORK_APPS = new Set(["core", "loopar"]);
import { elementsDict, elementsDefinition } from "../global/element-definition.ts";
import type { ElementDef } from "../global/element-definition.ts";
import { formulaFields, virtualFields, isVirtualField, fetchIfEmptyFields } from "../global/formula.ts";
import { calendarFields } from "../global/calendar.ts";
import { treeFields } from "../global/tree.ts";
import { writePolicyMap } from "../global/field-policy.ts";
import { deskHomes, listDeskPages } from "../document/desk-page.ts";
import { isAuditableEntity, AUDIT_COLUMN_NAMES, orderChildRows } from "../global/audit.ts";
import { migrateChildPositions } from "../global/child-position-migration.ts";
import { migrateElementsInDatabase } from "../global/element-migration.ts";
import { loadAppElements } from "../global/app-elements.ts";
import {PermissionManager} from "../auth/PermissionManager.ts"
import fs, { existsSync, readdirSync, readFileSync } from "fs";

import inflection from "inflection";
import { shouldRunJobs } from "../config/core-config.ts";
import { tenant } from "../../bin/tenant/tenant-builder.ts";
import { pickWebApp } from '../global/web-app-pick.ts';
import { syncForeignKeys } from '../document/foreign-keys.ts';
import { findSource } from '../source-files.ts';
import { DATA_KINDS } from '../document/clear-data.ts';
import type { KnexORM } from 'db-env';
import type Auth from '../auth/Auth.ts';
import type { EmailService } from '../email.ts';
import type { Server } from '../server/server.ts';
import type { StorageManager } from '../global/storage/index.ts';
import type * as Helpers from '../global/helper.ts';
import type * as DateUtils from '../global/date-utils.ts';
import type { EntityRef } from '../types.ts';

/** What loopar.throw() takes: a message, or the error's parts. */
export interface ThrowOptions {
  code?: number | string;
  status?: number;
  title?: string;
  message?: string;
  [key: string]: unknown;
}

/**
 * The tenant instance, layer by layer: Builder (refs, environment) → Core
 * (apps, entities, refs lookup) → Console → Document (documents, apis) →
 * Loopar (the tenant: auth, db, mail, server…). Abstract: only Loopar is
 * built; each layer may use what a later one defines, declared here.
 */
export abstract class Builder {
  // ── Tenant state, set by Loopar (constructor and init) ──
  declare ORM: typeof KnexORM;
  declare db: KnexORM;
  declare auth: Auth;
  declare mail: EmailService;
  declare storage: StorageManager;
  declare tenantId: string;
  /** sites/<tenant> */
  declare tenantPath: string;
  /** packages/loopar */
  declare pathCore: string;
  declare pathRoot: string;
  /** "loopar-" + sha1(tenant) */
  declare id: string;
  declare appsBasePath: string | undefined;
  declare utils: typeof Helpers;
  declare dateUtils: typeof DateUtils;
  declare systemSettings: Record<string, any> | undefined;
  /** The web apps of the tenant's site domains, by app name (build()). */
  declare webApps: Record<string, any> | undefined;
  declare deskMenu: unknown[];

  // ── Environment built here ──
  declare DBInitialized: boolean;
  declare DBServerInitialized: boolean;
  declare __installed__: boolean;
  declare __wasInstalled__: boolean;
  declare _provisioningRetryBooted: boolean;
  declare __TYPES__: Record<string, any>;
  declare __REFS__: Record<string, EntityRef>;
  declare __REFS_BY_APP__: Record<string, Record<string, EntityRef>>;
  declare __INSTALLED_APPS__: Record<string, unknown> | undefined;

  // ── Defined by later layers ──
  abstract get server(): Server;
  abstract set server(server: Server);
  abstract get installingApp(): string | false;
  abstract set installingApp(app: string | false);
  abstract get installing(): boolean;
  abstract get installedApps(): Record<string, unknown>;
  abstract unsetApp(app: string): Promise<void>;
  abstract throw(error: string | ThrowOptions, redirect?: string | null): never;
  abstract getRef(entity: string): EntityRef | null;
  abstract getRefs(app?: string | null, alls?: boolean): Record<string, EntityRef>;
  abstract getEntities(appName?: string): any[];
  abstract entityIsSingle(entity: unknown): 0 | 1;

  /**
   * installed-apps.json follows the App table (the source of truth): the
   * file drifted (apps uninstalled still listed, installed ones missing) and
   * the refs read it to decide which apps' entities this tenant serves.
   */
  async syncInstalledApps() {
    let rows;
    try {
      rows = await this.db.getAll('App', ['name']);
    } catch {
      return false; // No database yet (setup): nothing to compare with.
    }
    if (!Array.isArray(rows) || !rows.length) return false;

    const current = this.installedApps || {};
    const next = Object.fromEntries(rows.map(({ name }) => [name, current[name] ?? true]));
    const same = Object.keys(next).length === Object.keys(current).length
      && Object.keys(next).every((name) => name in current);
    if (same) return false;

    console.log(`[apps] installed-apps.json follows the App table: ${Object.keys(next).join(', ')}`);
    await fileManage.setConfigFile('installed-apps', next);
    this.__INSTALLED_APPS__ = next;
    return true;
  }

  async buildRefs() {
    let types = {};
    const docs = this.getEntities();
  
    const getEntityFields = (fields, { auditable = false } = {}) => {
      const getFields = fields => fields.reduce((acc, field) =>
        acc.concat(field, ...getFields(field.elements || [])), []);

      const declared = getFields(fields).filter(field => {
        const def: Partial<ElementDef> = elementsDict[field.element]?.def || {};
        // Virtual fields have no column: they are listed in __VIRTUAL__.
        return def.isWritable && !!field.data.name && !isVirtualField(field.data);
      }).map(field => field.data.name);

      const out = ["id", ...declared];
      if (auditable) out.push(...AUDIT_COLUMN_NAMES);

      return [...new Set(out)];
    }

    // FORM_TABLE fields live in __FIELDS__ so the save chain (childValuesReq
    // → #makeFields → DynamicField) picks them up, but they have no
    // physical column in the parent table. DB-column-aware consumers
    // (testFramework, SELECT-building helpers) read this list to skip them.
    const getFormTableFields = (fields) => {
      const getAll = fields => fields.reduce((acc, field) =>
        acc.concat(field, ...getAll(field.elements || [])), []);
      return getAll(fields)
        .filter(field => field.element === FORM_TABLE && !!field.data?.name)
        .map(field => field.data.name);
    }
  
    // Fields with a value per website language (see global/i18n-content.ts).
    const getTranslatableFields = (fields) => {
      const getAll = fields => fields.reduce((acc, field) =>
        acc.concat(field, ...getAll(field.elements || [])), []);
      return getAll(fields)
        .filter(field => !!field.data?.name && this.utils.trueValue(field.data?.translatable))
        .map(field => field.data.name);
    }

    // Light description of each named, stored field: what pickers need to
    // offer the fields of an entity (group by, cascade filters) and to infer
    // how a cascade is connected, without reading the entity JSON again.
    const getFieldMeta = (fields) => {
      const getAll = fields => fields.reduce((acc, field) =>
        acc.concat(field, ...getAll(field.elements || [])), []);
      const out = {};
      for (const field of getAll(fields)) {
        const data = field.data || {};
        const def: Partial<ElementDef> = elementsDict[field.element]?.def || {};
        if (!data.name || !def.isWritable || isVirtualField(data)) continue;
        const firstLine = typeof data.options === "string" ? data.options.split(/\r?\n/)[0].trim() : "";
        out[data.name] = {
          element: field.element,
          label: data.label || data.name,
          ...([CONNECTION, FORM_TABLE].includes(field.element) && firstLine ? { options: firstLine } : {}),
          ...(this.utils.trueValue(data.multiple) ? { multiple: 1 } : {}),
          ...(data.parent ? { parent: data.parent } : {}),
          ...(this.utils.trueValue(data.required) ? { required: 1 } : {}),
          // Submittable entities: may still change once the record is submitted.
          ...(this.utils.trueValue(data.allow_on_submit) ? { allow_on_submit: 1 } : {}),
        };
      }
      return out;
    }

    const refs = {};
    const types_ = {};
    const refsByApp = {};
    // An app is installed under its name ("Test App") and its entities carry
    // its folder ("test-app"): compare both as the folder (as getRefs does).
    const toAppKey = (app) => inflection.transform(String(app), ['capitalize', 'dasherize']).toLowerCase();
    const installed = new Set(Object.keys(this.installedApps || {}).map(toAppKey));
    const isMine = (app) => installed.has(toAppKey(app))
      || (app && this.installingApp && this.utils.compare(app, this.installingApp));

  
    // The framework's apps ship with it; any other app serves its entities
    // only while this tenant has it installed (or is installing it): an
    // uninstalled app's records stay in the database, unreachable.
    const servesApp = (app) => FRAMEWORK_APPS.has(String(app).toLowerCase()) || isMine(app);

    for (const doc of Object.values(docs)) {
      if (doc.__deleted_at__) continue;
      if (!servesApp(doc.__APP__)) continue;
  
      const isBuilder = (doc.build || ['Builder', 'Entity'].includes(doc.name)) ? 1 : 0;
      const isChild = doc.is_child ? 1 : 0;
      const isVirtual = doc.is_virtual ? 1 : 0;
      const isSingle = this.entityIsSingle(doc);
      const fields = this.utils.JSONparse(doc.doc_structure, []);
      const virtuals = virtualFields(fields);

      const id = parseInt(doc.id) || 0;

      const appKey = inflection.transform(doc.__APP__, ['capitalize', 'dasherize']).toLowerCase();
    
      const auditable = isAuditableEntity({
        name: doc.name,
        is_static: doc.is_static,
        is_child: isChild,
        is_single: isSingle,
        is_virtual: isVirtual,
        is_audited: doc.is_audited,
      });

      const ref = {
        id,
        __NAME__: doc.name,
        __APP__: doc.__APP__,
        __APP_KEY__: appKey,
        __ENTITY__: doc.__ENTITY__ || "Entity",
        __ROOT__: doc.entityRoot,
        is_single: isSingle,
        is_builder: isBuilder,
        is_child: isChild,
        is_virtual: isVirtual,
        // Records written only by the app's own flows (webhooks, jobs,
        // actions): the desk never creates or edits them by hand.
        read_only: this.utils.trueToBinary(doc.read_only),
        // What its records are, for Clear data (core/document/clear-data.ts):
        // "config" | "master" | "transaction", or null (never cleared).
        data_kind: DATA_KINDS.includes(doc.data_kind) ? doc.data_kind : null,
        naming_series: doc.naming_series || null,
        is_audited: auditable ? 1 : 0,
        // Draft → Submitted → Cancelled lifecycle (core/document/document-lifecycle.ts).
        is_submittable: auditable && this.utils.trueValue(doc.is_submittable) ? 1 : 0,
        // A 1:1 extension of another entity: its records are shown and saved
        // inside the base record's form (core/document/entity-extensions.ts).
        __EXTENDS__: doc.extends_entity && !isChild && !isSingle
          ? { entity: String(doc.extends_entity), field: doc.extends_field || null, label: doc.extension_label || null }
          : null,
        enable_history: this.utils.trueToBinary(doc.enable_history),
        enable_comments: this.utils.trueToBinary(doc.enable_comments),
        require_login_to_comment: this.utils.trueToBinary(doc.require_login_to_comment),
        __MODULE__: doc.__MODULE__,
        __TYPE__: doc.type,
        __FIELDS__: getEntityFields(fields, { auditable }),
        __FIELD_META__: getFieldMeta(fields),
        __FORM_TABLE_FIELDS__: getFormTableFields(fields),
        __TRANSLATABLE__: getTranslatableFields(fields),
        // Stored computed fields: { fieldName: formula }, recomputed on every save.
        __FORMULAS__: Object.fromEntries(Object.entries(formulaFields(fields)).filter(([name]) => !(name in virtuals))),
        // Virtual fields: { fieldName: formula | null }, computed on every
        // read and never stored (global/formula.ts; model ones: static get<Field>(rows)).
        __VIRTUAL__: virtuals,
        // Stored formulas that only fill their field while it is empty (editable).
        __FETCH_IF_EMPTY__: fetchIfEmptyFields(fields),
        // Date fields the calendar draws this entity by (global/calendar.ts), or null.
        __CALENDAR__: calendarFields(fields),
        // Parent field the tree nests this entity by (global/tree.ts), or null.
        __TREE__: treeFields(fields, doc.name),
        // Who may write each restricted field and through which path
        // (see global/field-policy.ts). Built from the entity JSON — server side.
        __WRITE_POLICY__: writePolicyMap(fields),
      };
  
      const key = this.utils.toEntityKey(doc.name);
      const clash = refs[key];
      if (clash && clash.__APP_KEY__ !== appKey) {
        // Entity names are unique per tenant, but the apps folder is shared:
        // a template and the sites created from it (or two tenants' sites)
        // ship the same page names. The tenant's own app wins — the one being
        // installed, else an installed one; folders this tenant doesn't use
        // never shadow it. Two of the tenant's apps clashing is an error.
        const rank = (app) => (app && this.installingApp && this.utils.compare(app, this.installingApp)) ? 2 : (isMine(app) ? 1 : 0);
        const mine = rank(doc.__APP__), theirs = rank(clash.__APP__);
        if (mine > 0 && theirs > 0) {
          console.error(
            `[refs] name collision: "${doc.name}" (${doc.__ENTITY__ || 'Entity'} in app "${doc.__APP__}") ` +
            `shadows "${clash.__NAME__}" (${clash.__ENTITY__} in app "${clash.__APP__}"). Rename one of them.`
          );
        }
        if (mine >= theirs) refs[key] = ref;
      } else {
        refs[key] = ref;
      }
  
      if (!refsByApp[appKey]) refsByApp[appKey] = {};
      refsByApp[appKey][key] = ref;
  
      if (isBuilder) {
        types_[doc.name] = {
          id,
          __ROOT__: doc.entityRoot,
          __NAME__: doc.name,
          __ENTITY__: doc.__ENTITY__ || "Entity",
          __BUILD__: doc.build || doc.name,
          __APP__: doc.__APP__,
          __ID__: doc.id,
          __TYPE__: doc.type,
          __MODULE__: doc.__MODULE__,
          __FIELDS__: getEntityFields(fields, { auditable }),
          __FORM_TABLE_FIELDS__: getFormTableFields(fields)
        };
      }
    }
  
    this.__REFS__ = refs;
    this.__TYPES__ = types_;
    this.__REFS_BY_APP__ = refsByApp;
  }

  makePath(...args) {
    let pathArray = args;

    if (!args[0].startsWith("./")) {
      pathArray = ["/", ...args];
    }

    const joinedPath = path.join(...pathArray);

    return this.utils.decamelize(joinedPath, { separator: '-' });
  }

  async buildIcons() {
    if (!this.__installed__) {
      // The setup wizard renders before any tenant is installed and its
      // components import this module: on a fresh clone (app/auto is not in
      // the repository) it must exist, even empty, or the first page fails.
      // A tenant still in setup has no segment of its own, but the shared
      // file must keep every other tenant's icons: an empty stub here wiped
      // them for the whole bundle.
      await this.writePreloadedIcons();
      return;
    }
    const refs = this.getRefs();
  
    const directIcons = [];
  
    const evalFields = (fields) => {
      fields = Array.isArray(fields) ? fields : [];
      return fields.reduce((acc, field) => {
        if (field.element === ICON_INPUT) {
          acc.push(field.data.name);
        }
        if ([ICON, FEATURE_CARD, LINK, BUTTON, LIST].includes(field.element)) {
          directIcons.push(field.data.icon);
        }
        if (field.elements) {
          acc.push(...evalFields(field.elements));
        }
        return acc;
      }, []);
    };
  
    const refIcons: Record<string, { isSingle?: unknown; isVirtual?: unknown; fields: string[] }> = {};
    Object.values(refs).forEach(ref => {
      const docJson = fileManage.getConfigFile(
        ref.__NAME__.replaceAll(' ', '-').toLowerCase(),
        ref.__ROOT__
      );
      if (docJson?.doc_structure) {
        const fields = evalFields(
          this.utils.JSONparse(docJson.doc_structure, docJson.doc_structure)
        );
        if (fields.length) refIcons[ref.__NAME__] = { fields, isSingle: ref.is_single, isVirtual: ref.is_virtual };
      }
    });
  
    const iconImports = new Set();
    for (const [entity, ent] of Object.entries(refIcons)) {
      // Rows live in a table only for plain entities: a single keeps its
      // values elsewhere and a virtual one has none (a table with its name can
      // still be there, left from before it became virtual — without columns).
      if (!ent.isSingle && !ent.isVirtual) {
        if (
          (await this.db.hasEntity(null, entity)) &&
          (await this.db.hasTable(entity))
        ) {
          for (const res of await this.db.getAll(entity, ent.fields)) {
            for (const field of ent.fields) {
              const icon = (res[field] || '').replaceAll(/[- ]/g, '');
              if (icon) iconImports.add(icon);
            }
          }
        }
      }
    }
  
    Object.values(elementsDefinition).forEach(ed => {
      ed.forEach(d => directIcons.push(d.icon));
    });
  
    const tenantIcons = Array.from(new Set([...iconImports, ...directIcons])).filter(Boolean);
  
    await fileManage.makeFile(
      'app/auto/icon-segments',
      this.tenantId,
      JSON.stringify(tenantIcons),
      'json',
      true
    );
  
    await this.writePreloadedIcons();
  }

  /**
   * app/auto/preloaded-icons.jsx: the icons of every existing tenant's segment,
   * so one client bundle serves them all. Written only when its content changes (a
   * rewrite reloads the dev client).
   */
  async writePreloadedIcons() {
    const segmentsDir = path.join(this.pathRoot, 'app/auto/icon-segments');
    // A segment outlives its tenant (destroyed tenants, test tenants): drop the
    // ones whose site folder is gone, or their icons stay in every bundle.
    const sitesDir = path.join(this.pathRoot, 'sites');
    const hasSite = (tenant) => !existsSync(sitesDir) || tenant === this.tenantId || existsSync(path.join(sitesDir, tenant));
    const segmentFiles = [];
    for (const file of existsSync(segmentsDir) ? readdirSync(segmentsDir).filter(f => f.endsWith('.json')) : []) {
      if (hasSite(file.slice(0, -'.json'.length))) {
        segmentFiles.push(file);
      } else {
        try { fs.rmSync(path.join(segmentsDir, file), { force: true }); } catch { /* left for the next build */ }
      }
    }
  
    const allIcons = Array.from(new Set(
      segmentFiles.flatMap(file => {
        try {
          return JSON.parse(readFileSync(path.join(segmentsDir, file), 'utf-8'));
        } catch {
          return [];
        }
      })
    )).filter(Boolean);
  
    const toSimpleKey  = (name) => name.charAt(0).toLowerCase() + name.slice(1);
    const isSimpleIcon = (name) => /^Si[A-Z]/.test(name);
  
    const lucideIconNames = allIcons
      .filter(name => !isSimpleIcon(name) && lucideIcons[name]);
  
    const simpleIconNames = allIcons
      .filter(name => isSimpleIcon(name) && simpleIcons[toSimpleKey(name)]);
  
    const lines = ['// this file is autogenerated — do not edit by hand'];
  
    if (lucideIconNames.length) {
      lines.push(`export { ${lucideIconNames.join(', ')} } from "lucide-react";`);
    }
  
    // Per-icon imports (not the barrel) so dev only loads the icons actually
    // used — importing from the barrel pulls all ~3000 simple-icons in dev.
    for (const name of simpleIconNames) {
      lines.push(`export { default as ${name} } from "@icons-pack/react-simple-icons/icons/${name}.mjs";`);
    }
  
    const content = lines.join('\n');
    const target = this.makePath(this.pathRoot, 'app/auto/preloaded-icons.jsx');
    if (existsSync(target) && readFileSync(target, 'utf-8') === content) return;
    await fileManage.makeFile('app/auto', 'preloaded-icons', content, 'jsx', true);
    }

  async build() {
    console.log('......Building Loopar.......');

    // App-provided page elements, before anything reads the definitions (icons, palette).
    loadAppElements(this.pathRoot);

    await this.makeDefaultFolders();
    if (this.installingApp) return;

    await this.buildRefs();
    // The App table may disagree with installed-apps.json (it drifted): when
    // it does, the file is corrected and the refs follow it.
    if (await this.syncInstalledApps()) await this.buildRefs();
   
    const writeFile = async (data) => {
      await fileManage.setConfigFile('loopar.config', data);

      await this.loadConfig(data);
    }

    /**
     * Desk menu: one entry per installed App, each with its home (the Desk
     * Page marked `is_home`, if any), its sidebar modules and the entities
     * inside them. The core app (loopar) goes last — it is the system area,
     * business apps lead the rail.
     */
    const writeDeskMenu = async (data) => {
      this.db.pagination = null;
      const byId = (a, b) => (a.id || 0) - (b.id || 0);

      const apps = (await this.db.getAll('App', ['id', 'name', 'description', 'icon'])).sort(byId);
      // The column arrives with the app update that adds submodules; the menu
      // is also built before that update runs.
      const hasParent = await this.db.qx().schema.hasColumn('Module', 'parent_module');
      const allModules = (await this.db.getAll(
        'Module',
        ['id', 'name', 'icon', 'description', 'app_name', 'in_sidebar', ...(hasParent ? ['parent_module'] : [])]
      )).sort(byId);
      // Submodules never show in the sidebar: they are sections of their parent.
      const modules = allModules.filter(m => this.utils.trueValue(m.in_sidebar) && !m.parent_module);
      const submodulesOf = {};
      for (const m of allModules) {
        if (m.parent_module) (submodulesOf[m.parent_module] ??= []).push(m.name);
      }
      const entities = (await this.db.getAll('Entity', ['id', 'name', 'is_single', 'module'])).sort(byId);

      const routesByModule = {};
      for (const e of entities) {
        (routesByModule[e.module] ??= []).push({ link: e.is_single ? 'update' : e.name, description: e.name });
      }
      // Desk pages are files, not Entity rows: listed too, so a page opened
      // from its module still marks its own app active in the rail.
      for (const page of listDeskPages()) {
        if (page.module) (routesByModule[page.module] ??= []).push({ link: page.name, description: page.name });
      }

      const homes = deskHomes();
      const menu = [];
      for (const app of apps) {
        const appModules = modules
          .filter(m => this.utils.compare(m.app_name, app.name))
          .map(m => {
            const submodules = submodulesOf[m.name] || [];
            return {
              link: m.name, icon: m.icon, description: m.description, submodules,
              // A document of a submodule keeps its parent (and its app) active.
              routes: [m.name, ...submodules].flatMap(name => routesByModule[name] || []),
            };
          });

        if (appModules.length) {
          menu.push({ name: app.name, description: app.description || app.name, icon: app.icon, home: homes[app.name] || null, modules: appModules });
        }
      }

      const core = menu.findIndex(a => a.name === 'loopar');
      if (core > -1) menu.push(...menu.splice(core, 1));

      data.deskMenu = menu;
      this.deskMenu = menu;

      await writeFile(data);
    }

    const data: Record<string, any> = {
      DBInitialized: this.DBInitialized,
      deskMenu: []
    };

    this.DBServerInitialized = await this.db.testServer();
    this.DBInitialized = (this.DBServerInitialized && await this.db.testDatabase());
    // Installed = the framework schema is complete AND the Administrator
    // exists. An install that broke after creating the tables but before the
    // Administrator left a tenant that booted as installed with nobody able
    // to sign in, and the wizard refused to run again ("already installed").
    const frameworkReady = (this.DBInitialized && await this.db.testFramework("loopar"));
    const hasAdministrator = this.DBInitialized && await this.#hasAdministrator();
    this.__installed__ = frameworkReady && hasAdministrator;

    let wasInstalledHint = false;
    if (this.DBInitialized) {
      try {
        if (await this.db.hasTable("App")) {
          wasInstalledHint = (await this.db.count("App", "loopar")) > 0;
        }
      } catch (e) {
        console.warn(
          `[loopar.build] Could not probe App table for __wasInstalled__: ${e.message}`
        );
      }
    }
    // Without an Administrator the install never finished: route to the
    // install wizard, not to /system/update (an update creates no user).
    this.__wasInstalled__ = this.DBInitialized && hasAdministrator && (this.__installed__ || wasInstalledHint);

    if (!this.__wasInstalled__ && this.installedApps?.loopar) {
      await this.unsetApp("loopar");
    }

    data.DBInitialized = this.DBInitialized;
    data.DBServerInitialized = this.DBServerInitialized;
    data.__installed__ = this.__installed__;

    if (data.__installed__) {
      // Child tables need their position column before anything reads them in order.
      await migrateChildPositions(this);
      // Stored page trees must not reference removed/renamed elements.
      await migrateElementsInDatabase(this, { fs, path });
      // Database foreign keys follow the refs (PostgreSQL/MySQL). Never throws.
      await syncForeignKeys(this.db);

      const loadWebApp = async (appName) => {
        const webApp = appName ? await this.db.getParseDoc('App', appName) : null;
        const appRows = (entity) => orderChildRows(this.db.qx()(entity)
          .where({ parent_id: webApp.id, parent_document: "App" }))
          .select("*");
        return {
          ...(webApp || {}),
          menu_items: webApp ? await appRows("Menu Item") : [],
          menu_actions: webApp ? await appRows("Menu Action") : []
        };
      };

      const settings = await this.db.getDoc('System Settings');
      // System Settings' choice, or the first installed app with a website
      // (global/web-app-pick.ts): installing a site is enough to publish it.
      let activeWebApp = settings.active_web_app || null;
      try {
        activeWebApp = pickWebApp(activeWebApp, await this.db.getAll('App', ['id', 'name', 'has_website']));
      } catch (e) {
        console.warn(`[web app] could not list installed apps: ${e.message}`);
      }
      data.webApp = await loadWebApp(activeWebApp);

      // One entry per app mapped to a site domain (tenant config `sites`);
      // loopar.webApp picks the request's one by host.
      data.webApps = {};
      const siteApps = new Set(Object.values(tenant.readTenant(this.tenantId)?.sites || {}));
      for (const appName of siteApps) {
        data.webApps[appName] = appName === data.webApp.name ? data.webApp : await loadWebApp(appName);
        if (!data.webApps[appName].name) {
          console.warn(`[sites] web app "${appName}" is not installed in tenant ${this.tenantId}; its domains fall back to the default web app.`);
        }
      }

      await writeDeskMenu(data);

      await PermissionManager.boot();

      await this.resumeProvisioningRetry();
    } else {
      await writeFile(data);
    }
  }

  _isControlPlane() {
    return tenant.isControlPlane(this.tenantId);
  }

  /**
   * Control-plane boot hook: re-run any provisioning that was mid-flight
   * when the previous process died (or that's overdue per its persisted
   * `retry_after`). Best-effort: errors are logged and swallowed because
   * we never want a retry-sweep glitch to block the boot.
   */
  /** The Administrator user exists — the last step of a first install. */
  async #hasAdministrator() {
    try {
      if (!(await this.db.hasTable("User"))) return false;
      return (await this.db.count("User", "Administrator")) > 0;
    } catch (e) {
      console.warn(`[loopar.build] Could not probe the Administrator user: ${e.message}`);
      return false;
    }
  }

  async resumeProvisioningRetry() {
    if (!shouldRunJobs()) return;
    if (this._provisioningRetryBooted) return;
    if (!this._isControlPlane()) return;
    // Belt-and-braces: even on the control plane, only proceed if the
    // Subscription entity is actually installed (i.e. apps/control is in).
    if (!this.getRef("Subscription")) return;

    let runProvisioningRetrySweep;
    try {
      const modPath = findSource(path.join(this.pathRoot, 'apps/control/modules/subscriptions/provisioning'));
      if (!modPath) throw new Error('apps/control/modules/subscriptions/provisioning not found');
      ({ runProvisioningRetrySweep } = await import(`file://${modPath}`));
    } catch (e) {
      console.warn(`[resumeProvisioningRetry] module not available: ${e.message}`);
      return;
    }

    try {
      const out = await runProvisioningRetrySweep();
      if (out.attempted > 0) {
        console.log(
          `✅ Provisioning resumed (${out.succeeded}/${out.attempted} ok, ${out.failed} fail)`
        );
      }
      this._provisioningRetryBooted = true;
    } catch (e) {
      console.warn(`[resumeProvisioningRetry] sweep failed: ${e.message}`);
    }
  }

  async rebuildVite() {
    console.log('*********Restarting Vite*********');
    await this.server.vite.restart();
    console.log('*********Reloading Browser*********');
    await this.server.vite.ws.send({ type: 'full-reload' });
  }

  async loadConfig(data = null) {
    if (data) {
      Object.assign(this, data);
    } else {
      const globalConfig = fileManage.getConfigFile("redis.config", "config")
      await this.loadConfig({...fileManage.getConfigFile('loopar.config'), ...globalConfig});
    }
  }

  async writeDefaultSSettings() {
    await fileManage.makeFolder("config");
    await fileManage.makeFolder("sites", this.tenantId, "config");

    if (!fileManage.existFileSync(path.join('sites',this.tenantId, "config", 'db.config.json'))) {
      await fileManage.setConfigFile('db.config', {});
    }

    if (!fileManage.existFileSync(path.join('sites', this.tenantId, 'config', 'loopar.config.json'))) {
      await fileManage.setConfigFile('loopar.config', {});
    }
  }

  async buildGlobalEnvironment() {
    GlobalEnvironment();

    global.Crypto = crypto;
    global.AJAX = 'POST';
    global.env = {};

    await this.writeDefaultSSettings();
    global.env.looparConfig = fileManage.getConfigFile('loopar.config');
  }

  async makeDefaultFolders() {
    await fileManage.makeFolder("apps");
    await fileManage.makeFolder("app", "auto");
    await fileManage.makeFolder('uploads', "public", "thumbnails");
    await fileManage.makeFolder('uploads', "private", "thumbnails");
  }
}