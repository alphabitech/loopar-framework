
'use strict';

import { loopar, BaseDocument } from 'loopar';
import { themeCSS } from './theme-css.ts';
import fs from 'fs'
import type definition from './system-settings.def.ts';

export default interface SystemSettings extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], SystemSettings> {} }

export default class SystemSettings extends BaseDocument {
  constructor(props) {
    super(props);
  }

  async save(options?) {
    await super.save(options);
    // loopar.getSettings() caches the row: drop it so readers see this save.
    loopar.systemSettings = undefined;
    await this.setTheme();
    // A new Active Storage takes effect now, not at the next restart.
    await loopar.applyStorage();

    await loopar.build();
  }

  async onLoad() {
    await super.onLoad();
  }

  async setTheme() {
    // The tenant theme: used by every site whose web app has no theme of its own.
    const css = await themeCSS(this.theme, { fallbackTheme: 'slate' });
    fs.writeFileSync(loopar.makePath(loopar.tenantPath, 'theme.css'), css, 'utf8');
  }
}