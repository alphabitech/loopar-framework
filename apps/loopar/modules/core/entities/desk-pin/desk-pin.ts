'use strict';

import { BaseDocument } from 'loopar';
import type definition from './desk-pin.def.ts';

/**
 * Pages one user pinned to the desk shortcuts menu (top bar grid). One record
 * per user, written by the menu through DeskPinController.actionSave; see
 * core/document/desk-pins.ts.
 */
export default interface DeskPin extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], DeskPin> {} }

export default class DeskPin extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
