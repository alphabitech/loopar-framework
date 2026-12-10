'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './workflow-transition.def.ts';

/** The entity's fields, read by TypeScript from its definition (workflow-transition.def.ts). */
export default interface WorkflowTransition extends FieldsOf<typeof entityDefinition> {}

export default class WorkflowTransition extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
