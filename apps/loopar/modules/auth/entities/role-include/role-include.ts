'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './role-include.def.ts';

/** A role included by another role (child row of Role.includes): its grants come along. */
/** The entity's fields, read by TypeScript from its definition (role-include.def.ts). */
export default interface RoleInclude extends FieldsOf<typeof entityDefinition> {}

export default class RoleInclude extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
