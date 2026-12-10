'use strict';

import { BaseDocument } from 'loopar';
import type definition from './scheduled-job.def.ts';

/** One scheduled job of one app in this tenant; rows are created by core/global/scheduler.ts. */
export default interface ScheduledJob extends FieldsOf<typeof definition> {}

export default class ScheduledJob extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
