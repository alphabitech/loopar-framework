'use strict';

import { BaseDocument, fileManage, loopar, tenant } from 'loopar';
import { buildInstaller } from './builder.ts';
import { recordAppChange } from 'loopar/core/document/app-history';
import { recordDevelopment } from 'loopar/apps/core/modules/system/forms/installer/app-source';
import { themeCSS } from '../../../settings/entities/system-settings/theme-css.ts';
import fs from 'fs';
import path from 'path';
import type definition from './app.def.ts';

export default interface App extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], App> {} }

export default class App extends BaseDocument {
  constructor(props) {
    super(props);
  }

  async save(makeStructure: boolean | Record<string, any> = true) {
    const args = arguments[0] || {};
    const isNew = this.__IS_NEW__;

    if (makeStructure && !loopar.installing) {
      await this.validateAppVersion();
    }

    this.autor = (!this.autor || this.autor === '')
      ? loopar.currentUser.email
      : this.autor;
    this.version = (!this.version || this.version === '')
      ? '0.0.1'
      : this.version;

    await super.save(args);
    await this.writeTheme();

    if (makeStructure) await this.makeAppStructure();

    if (isNew) loopar.setApp({ [this.name]: this.version });

    await loopar.build();

    return true;
  }

  /**
   * A web app may carry its own theme (served on its site domains instead of
   * the tenant theme). Stored per tenant: sites/<tenant>/themes/<app>.css.
   */
  async writeTheme() {
    const file = loopar.makePath(loopar.tenantPath, 'themes', `${this.name}.css`);
    const css = await themeCSS(this.theme);
    if (css) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, css, 'utf8');
    } else if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }

  async validateAppVersion() {
    if (this.__IS_NEW__) return;

    const installerData = fileManage.getConfigFile(
      'installer',
      loopar.makePath('apps', this.name)
    );
    const physical = installerData?.App?.version;
    if (!physical) return;

    const installedApp = await loopar.getApp(this.name);
    const installed = installedApp?.version;
    if (!installed) return;

    if (this.#compareVersion(physical, installed) > 0) {
      loopar.throw(
        `Cannot save "${this.name}": ` +
        `physical version (${physical}) is ahead of installed (${installed}). ` +
        `Run <a href="/desk/App Manager/list">Update</a> first to sync the database.`
      );
    }
  }


  #compareVersion(a, b) {
    const pa = (a || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
    const pb = (b || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return pa[i] - pb[i];
    }
    return 0;
  }

  async makeAppStructure() {
    if (loopar.installing) return;

    await fileManage.makeFolder(loopar.makePath('apps', this.name), 'modules');
    await fileManage.makeFolder(loopar.makePath('apps', this.name), 'public', 'uploads', 'thumbnails');

    if (!await loopar.db.count('Module', this.name)) {
      const newModule = await loopar.newDocument('Module', {
        name: this.name,
        description: this.name,
        app_name: this.name,
        icon: this.icon,
        in_sidebar: 1,
      });
      await newModule.save();
    }

    await fileManage.makeClass(loopar.makePath('apps', this.name), 'installer', {
      IMPORTS: { CoreInstaller: 'loopar' },
      EXTENDS: 'CoreInstaller',
    });

    this.__IS_NEW__ = false;
    await this.bump('patch');
  }

  async bump(type) {
    const version: (string | number)[] = this.version.split('.');

    switch (type) {
      case 'major':
        version[0] = parseInt(String(version[0])) + 1;
        version[1] = 0;
        version[2] = 0;
        break;
      case 'minor':
        version[1] = parseInt(String(version[1])) + 1;
        version[2] = 0;
        break;
      case 'patch':
        version[2] = parseInt(String(version[2])) + 1;
        break;
    }

    this.version = version.join('.');
    await this.save(false);
    await this.buildInstaller();
    // This tenant's database is now at the new version (made here, not installed from a commit).
    await recordDevelopment(this.name, this.version)
      .catch((e) => console.warn(`[app] could not record the version of ${this.name}: ${e.message}`));

    return true;
  }

  async buildInstaller() {
    await buildInstaller({ app: this.name, version: this.version });
  }

  async setOnInstall() {
    await fileManage.setConfigFile('installed-apps', {
      ...fileManage.getConfigFile('installed-apps'),
      [this.name]: this.version,
    });
    return true;
  }

  async unInstall() {
    const from = this.version || null;
    await loopar.unInstallApp(this.name);
    // Through loopar: it keeps its in-memory copy in step (a direct file write
    // left the cache stale, and the next setApp wrote the app back).
    await loopar.unsetApp(this.name);
    await this.#releaseWebsite();
    recordAppChange({ action: 'uninstall', app: this.name, from });
    return await loopar.build();
  }

  /**
   * An uninstalled app no longer serves a website here: its domains leave
   * this tenant's Domains (and the proxy) and its own theme file goes.
   */
  async #releaseWebsite() {
    const theme = loopar.makePath(loopar.tenantPath, 'themes', `${this.name}.css`);
    if (fs.existsSync(theme)) fs.unlinkSync(theme);

    const sites = tenant.readTenant(loopar.tenantId)?.sites || {};
    const kept = Object.fromEntries(Object.entries(sites).filter(([, app]) => app !== this.name));
    if (Object.keys(kept).length === Object.keys(sites).length) return;

    await tenant.saveTenant({ NAME: loopar.tenantId, sites: kept });
    const { refreshRouting } = await import('loopar/bin/tenant/tenant-ops');
    await refreshRouting();
  }
}
