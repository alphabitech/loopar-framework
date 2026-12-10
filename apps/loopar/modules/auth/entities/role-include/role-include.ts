'use strict';

import { BaseDocument } from 'loopar';
import type definition from './role-include.def.ts';

/** A role included by another role (child row of Role.includes): its grants come along. */
export default interface RoleInclude extends FieldsOf<typeof definition> {}

export default class RoleInclude extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
