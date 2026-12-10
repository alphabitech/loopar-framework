'use strict';

import { BaseDocument, loopar } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './letterhead.def.ts';

/** Tagline and footer printed with the Company identity. One can be the default (see print formats). */
/** The entity's fields, read by TypeScript from its definition (letterhead.def.ts). */
export default interface Letterhead extends FieldsOf<typeof entityDefinition> {}

export default class Letterhead extends BaseDocument {
  constructor(props) {
    super(props);
  }

  async save(options?) {
    await super.save(options);

    // Only one default: marking this one unmarks the rest.
    if (loopar.utils.trueValue(this.is_default)) {
      const others = await loopar.db.getAll("Letterhead", ["name"], { is_default: 1 });
      for (const row of others) {
        if (row.name !== this.name) await loopar.db.setValue("Letterhead", "is_default", 0, row.name);
      }
    }
  }
}
