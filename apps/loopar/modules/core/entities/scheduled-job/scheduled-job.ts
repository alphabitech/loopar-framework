'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './scheduled-job.def.ts';

/** One scheduled job of one app in this tenant; rows are created by core/global/scheduler.ts. */
/** The entity's fields, read by TypeScript from its definition (scheduled-job.def.ts). */
export default interface ScheduledJob extends FieldsOf<typeof entityDefinition> {}

export default class ScheduledJob extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
