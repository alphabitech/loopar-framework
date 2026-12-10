'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './calendar-share.def.ts';

/** A role a calendar is shared with: its members see the calendar's events. */
/** The entity's fields, read by TypeScript from its definition (calendar-share.def.ts). */
export default interface CalendarShare extends FieldsOf<typeof entityDefinition> {}

export default class CalendarShare extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
