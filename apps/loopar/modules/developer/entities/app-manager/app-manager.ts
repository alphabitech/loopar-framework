'use strict';

import fs from 'fs';
import path from 'path';
import { BaseDocument, loopar, fileManage, tenant } from 'loopar';
import { statusApp, getRemoteUrl } from './git-actions.ts';
import { readAppHistory } from 'loopar/core/document/app-history';
import { appVisibility, visibilityChoices, seesOnlyOffered, isOffered } from 'loopar/core/document/app-visibility';
import { librariesState } from 'loopar/core/document/app-libraries';
import { headSource, installedSources } from 'loopar/apps/core/modules/system/forms/installer/app-source';
import {
  isTemplateHeader, isTemplateHostTenant, belongsToOtherTenant, defaultDemoDomain, parseRequires,
} from 'loopar/apps/core/modules/system/forms/installer/template';
import type definition from './app-manager.def.ts';

const PAGE_SIZE = 24;
const FRAMEWORK = 'loopar';
const isOn = (v) => v === true || v === 1 || v === '1' || v === 'true';

/**
 * App Manager: a read-only directory of the apps on this server (no table).
 * Rows come from apps/<folder>/installer.json plus this tenant's install
 * state; git status is read only for the rows of the page being shown.
 * Lifecycle and git actions live in the controller.
 */
export default interface AppManager extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AppManager> {} }

export default class AppManager extends BaseDocument {
  constructor(props) {
    super(props);
  }

  /** Every app folder with an installer.json header, cheap fields only. */
  static async headers() {
    const appsRoot = loopar.makePath(loopar.pathRoot, 'apps');
    const rows = [];

    for (const dirent of await fs.promises.readdir(appsRoot, { withFileTypes: true })) {
      if (!dirent.isDirectory() || dirent.name.startsWith('.')) continue;
      const installer = fileManage.getConfigFile('installer', loopar.makePath('apps', dirent.name));
      const header = installer?.App;
      // A site created from a template is private to its tenant.
      if (!header?.name || belongsToOtherTenant(header)) continue;

      // Description and icon live in the App record the installer ships.
      const appDoc = installer.documents?.[`App:${header.name}`] || {};
      const installedApp = await loopar.getApp(header.name);
      const version = header.version || '0.0.1';
      const isTemplate = isTemplateHeader(header);
      const folderMismatch = dirent.name !== header.name;
      const hasGit = !folderMismatch && fs.existsSync(path.join(appsRoot, header.name, '.git'));
      const isFramework = header.name === FRAMEWORK && !hasGit;
      const templateHost = isTemplate && isTemplateHostTenant();

      rows.push({
        name: header.name,
        description: appDoc.description || installedApp?.description || '',
        icon: appDoc.icon || installedApp?.icon || '',
        autor: appDoc.autor || installedApp?.autor || '',
        version,
        installed: installedApp ? 1 : 0,
        installed_version: installedApp ? installedApp.version : version,
        is_template: isTemplate ? 1 : 0,
        has_website: isOn(appDoc.has_website ?? installedApp?.has_website) ? 1 : 0,
        requires: parseRequires(header.requires ?? appDoc.requires).filter((r) => r !== FRAMEWORK),
        git_repo: appDoc.git_repo || '',
        // The app's own libraries on this server (none | missing | stale | ok).
        libraries: folderMismatch ? { state: 'none', libraries: [] } : librariesState(dirent.name),
        folder: dirent.name,
        folder_mismatch: folderMismatch,
        has_git: hasGit,
        is_framework: isFramework,
        template_host: templateHost,
        template_locked: isTemplate && process.env.NODE_ENV === 'production' && !templateHost,
        ...(templateHost ? { default_demo_domain: defaultDemoDomain(header.name) } : {}),
      });
    }

    // A managed workspace isn't shown the server's private apps (app-visibility.ts).
    if (seesOnlyOffered()) {
      const offered = await Promise.all(rows.map((row) => isOffered(row.name, fileManage.getConfigFile('installer', loopar.makePath('apps', row.folder))?.App)));
      for (let i = rows.length - 1; i >= 0; i--) if (!offered[i]) rows.splice(i, 1);
    }

    // The framework first, then installed apps, then by name.
    return rows.sort((a, b) =>
      (b.is_framework - a.is_framework) || (b.installed - a.installed) || a.name.localeCompare(b.name));
  }

  /** Remote and working-tree state of the given rows (in place). */
  static async withGitStatus(rows) {
    const installed = installedSources();
    // Whether managed workspaces are offered each app: the control plane's to see and decide.
    const decides = tenant.isControlPlane(loopar.tenantId);
    const choices = decides ? visibilityChoices() : {};
    await Promise.all(rows.map(async (app) => {
      // What this tenant's database was installed from (sites/<tenant>/config/app-sources.json).
      app.installed_source = installed[app.name] || null;
      if (decides && app.name !== FRAMEWORK && !app.folder_mismatch) {
        app.visibility = await appVisibility(app.name);
        app.visibility_choice = choices[app.name] || null;
      }
      if (!app.has_git && !app.is_framework) {
        app.remote_url = '';
        app.repo_status = null;
        app.source = null;
        return;
      }
      // Where the code is: its commit, and the version tag when pinned to one.
      app.source = await headSource(app.name).catch(() => null);
      try {
        app.remote_url = (await getRemoteUrl(app.name)) || app.git_repo || '';
      } catch {
        app.remote_url = app.git_repo || '';
      }
      try {
        app.repo_status = await statusApp(app.name);
      } catch {
        app.repo_status = null;
      }
    }));
    return rows;
  }

  /** Search: text in name/description, plus the switches of the search form. */
  static filter(rows, q) {
    if (!q) return rows;
    const query = typeof q === 'string' ? { name: q } : q;
    const term = String(query.q || query.name || '').trim().toLowerCase();
    return rows.filter((r) =>
      (!term || r.name.toLowerCase().includes(term) || r.description.toLowerCase().includes(term)) &&
      (!isOn(query.installed) || r.installed) &&
      (!isOn(query.is_template) || r.is_template));
  }

  /** The dependency graph: every app (unfiltered), what it requires, and its state. */
  static graph(rows) {
    // The framework too: every app depends on it (the graph's root).
    return rows
      .map(({ name, description, icon, installed, is_framework, is_template, template_locked, requires, folder_mismatch }) =>
        ({ name, description, icon, installed, is_framework, is_template, template_locked, requires, folder_mismatch }));
  }

  async getList({ fields = null, q = null, rowsOnly = false }: Record<string, any> = {}) {
    const entityName = this.__ENTITY__.name;
    const all = await AppManager.headers();
    const rows = AppManager.filter(all, q);

    const totalRecords = rows.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / PAGE_SIZE));
    const page = Math.min(Math.max(1, loopar.getPage(entityName) || 1), totalPages);
    const pageRows = await AppManager.withGitStatus(rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE));

    return Object.assign((rowsOnly ? {} : await this.__meta__()), {
      labels: this.getFieldListLabels(),
      fields: fields || this.getFieldListNames(),
      rows: pageRows,
      dependencies: AppManager.graph(all),
      // What was installed, updated or removed here, by whom — from this desk or the control plane.
      history: readAppHistory(),
      // Where code work (git, versions, Get App) runs: the other tenants point there.
      control_plane: tenant.controlPlaneTenants().map((name) => ({
        name, domain: tenant.readTenant(name)?.domain || `${name}.localhost`,
      })),
      pagination: { page, pageSize: PAGE_SIZE, totalPages, totalRecords, sortBy: 'name', sortOrder: 'asc', __ENTITY__: entityName },
      q,
    });
  }

  async save() {
    loopar.throw({ code: 405, message: 'App Manager lists the apps on disk: edit the App instead.' });
  }

  async delete() {
    loopar.throw({ code: 405, message: 'App Manager lists the apps on disk: uninstall the App instead.' });
  }
}
