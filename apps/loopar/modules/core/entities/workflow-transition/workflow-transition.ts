'use strict';

import { BaseDocument } from 'loopar';
import type definition from './workflow-transition.def.ts';

export default interface WorkflowTransition extends FieldsOf<typeof definition> {}

export default class WorkflowTransition extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
