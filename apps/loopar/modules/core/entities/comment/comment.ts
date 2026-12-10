
'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './comment.def.ts';

/** The entity's fields, read by TypeScript from its definition (comment.def.ts). */
export default interface Comment extends FieldsOf<typeof entityDefinition> {}

export default class Comment extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
