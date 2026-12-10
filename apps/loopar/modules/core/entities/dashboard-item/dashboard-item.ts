'use strict';

import { BaseDocument } from 'loopar';
import type definition from './dashboard-item.def.ts';

export default interface DashboardItem extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], DashboardItem> {} }

export default class DashboardItem extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
