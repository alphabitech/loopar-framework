'use strict';

import { BaseDocument } from 'loopar';
import type definition from './calendar-share.def.ts';

/** A role a calendar is shared with: its members see the calendar's events. */
export default interface CalendarShare extends FieldsOf<typeof definition> {}

export default class CalendarShare extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
