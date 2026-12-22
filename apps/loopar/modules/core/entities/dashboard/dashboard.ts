'use strict';

import { BaseDocument } from 'loopar';
import type definition from './dashboard.def.ts';

/** A dashboard people create in the desk: a record of this site (an app's own are files, see Dashboard Builder). */
export default interface Dashboard extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Dashboard> {} }

export default class Dashboard extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
