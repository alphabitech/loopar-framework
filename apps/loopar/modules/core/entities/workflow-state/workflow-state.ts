'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './workflow-state.def.ts';

/** The entity's fields, read by TypeScript from its definition (workflow-state.def.ts). */
export default interface WorkflowState extends FieldsOf<typeof entityDefinition> {}

export default class WorkflowState extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
