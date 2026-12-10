'use strict';

import { BaseDocument } from 'loopar';
import type definition from './workflow-transition.def.ts';

export default interface WorkflowTransition extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], WorkflowTransition> {} }

export default class WorkflowTransition extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
