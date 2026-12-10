
'use strict';

import { Entity } from '../../../../../loopar/modules/core/entities/entity/entity.ts';
import { loopar } from "loopar";
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './form-builder.def.ts';

/** The entity's fields, read by TypeScript from its definition (form-builder.def.ts). */
export default interface FormBuilder extends FieldsOf<typeof entityDefinition> {}

export default class FormBuilder extends Entity {
  constructor(props) {
    super(props);
  }

  async modulePath() {
    return loopar.makePath("apps", this.__APP__, "modules", this.module, "forms");
  }
}