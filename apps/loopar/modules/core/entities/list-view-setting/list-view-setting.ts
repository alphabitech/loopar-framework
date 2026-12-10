'use strict';

import { BaseDocument } from 'loopar';
import type definition from './list-view-setting.def.ts';

/**
 * One user's settings for the list of one entity (column order, hidden and
 * extra columns, widths, sort). Written by the list itself through
 * ListViewSettingController.actionSave; see core/global/list-settings.ts.
 */
export default interface ListViewSetting extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], ListViewSetting> {} }

export default class ListViewSetting extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
