'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './naming-series.def.ts';

/** Counter for one naming series key; written by core/document/naming-series.ts. */
/** The entity's fields, read by TypeScript from its definition (naming-series.def.ts). */
export default interface NamingSeries extends FieldsOf<typeof entityDefinition> {}

export default class NamingSeries extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
