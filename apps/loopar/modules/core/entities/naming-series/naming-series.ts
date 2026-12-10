'use strict';

import { BaseDocument } from 'loopar';
import type definition from './naming-series.def.ts';

/** Counter for one naming series key; written by core/document/naming-series.ts. */
export default interface NamingSeries extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], NamingSeries> {} }

export default class NamingSeries extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
