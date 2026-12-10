'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './desk-pin.def.ts';

/**
 * Pages one user pinned to the desk shortcuts menu (top bar grid). One record
 * per user, written by the menu through DeskPinController.actionSave; see
 * core/document/desk-pins.ts.
 */
/** The entity's fields, read by TypeScript from its definition (desk-pin.def.ts). */
export default interface DeskPin extends FieldsOf<typeof entityDefinition> {}

export default class DeskPin extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
