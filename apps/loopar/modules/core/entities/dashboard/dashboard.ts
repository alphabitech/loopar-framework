'use strict';

import { BaseDocument } from 'loopar';
import type definition from './dashboard.def.ts';

/** A board of charts and numbers built by users in the desk (records, not files). */
export default interface Dashboard extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Dashboard> {} }

export default class Dashboard extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
