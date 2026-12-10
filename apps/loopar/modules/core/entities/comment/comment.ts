
'use strict';

import { BaseDocument } from 'loopar';
import type definition from './comment.def.ts';

export default interface Comment extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], Comment> {} }

export default class Comment extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
