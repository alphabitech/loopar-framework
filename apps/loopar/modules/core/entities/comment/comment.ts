
'use strict';

import { BaseDocument } from 'loopar';
import type definition from './comment.def.ts';

export default interface Comment extends FieldsOf<typeof definition> {}

export default class Comment extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
