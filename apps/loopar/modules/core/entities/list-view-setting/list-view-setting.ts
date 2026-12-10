'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './list-view-setting.def.ts';

/**
 * One user's settings for the list of one entity (column order, hidden and
 * extra columns, widths, sort). Written by the list itself through
 * ListViewSettingController.actionSave; see core/global/list-settings.ts.
 */
/** The entity's fields, read by TypeScript from its definition (list-view-setting.def.ts). */
export default interface ListViewSetting extends FieldsOf<typeof entityDefinition> {}

export default class ListViewSetting extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
