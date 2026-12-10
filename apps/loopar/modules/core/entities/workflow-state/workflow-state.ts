'use strict';

import { BaseDocument } from 'loopar';
import type definition from './workflow-state.def.ts';

export default interface WorkflowState extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], WorkflowState> {} }

export default class WorkflowState extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
