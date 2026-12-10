'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './dashboard-item.def.ts';

/** The entity's fields, read by TypeScript from its definition (dashboard-item.def.ts). */
export default interface DashboardItem extends FieldsOf<typeof entityDefinition> {}

export default class DashboardItem extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
