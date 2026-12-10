
'use strict';

import { loopar, BaseDocument } from 'loopar';
import { themeCSS } from './theme-css.ts';
import fs from 'fs'
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './system-settings.def.ts';

/** The entity's fields, read by TypeScript from its definition (system-settings.def.ts). */
export default interface SystemSettings extends FieldsOf<typeof entityDefinition> {}

export default class SystemSettings extends BaseDocument {
  constructor(props) {
    super(props);
  }

  async save() {
    await super.save();
    await this.setTheme();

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