
'use strict';

import Builder from '../../../../../loopar/modules/core/entities/entity/entity.ts';
import { loopar } from "loopar";
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './view-builder.def.ts';

/** The entity's fields, read by TypeScript from its definition (view-builder.def.ts). */
export default interface ViewBuilder extends FieldsOf<typeof entityDefinition> {}

export default class ViewBuilder extends Builder {
  constructor(props) {
    super(props);
  }

  async modulePath() {
    return loopar.makePath("apps", this.__APP__, "modules", this.module, "views");
  }
}