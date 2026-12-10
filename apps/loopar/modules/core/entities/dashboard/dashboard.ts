'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './dashboard.def.ts';

/** A board of charts and numbers built by users in the desk (records, not files). */
/** The entity's fields, read by TypeScript from its definition (dashboard.def.ts). */
export default interface Dashboard extends FieldsOf<typeof entityDefinition> {}

export default class Dashboard extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
