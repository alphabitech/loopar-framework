'use strict';

import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './saved-view.def.ts';

/**
 * A named view of an entity's list: its filters, sort, view type and report,
 * private to its user or shared with everyone who can open the list. Written
 * by the list itself through SavedViewController; see
 * packages/loopar/core/document/saved-views.ts.
 */
/** The entity's fields, read by TypeScript from its definition (saved-view.def.ts). */
export default interface SavedView extends FieldsOf<typeof entityDefinition> {}

export default class SavedView extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
