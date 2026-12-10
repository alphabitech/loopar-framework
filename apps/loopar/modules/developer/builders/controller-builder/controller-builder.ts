
'use strict';

import { Entity } from '../../../../../loopar/modules/core/entities/entity/entity.ts';
import { loopar } from "loopar";
import type definition from './controller-builder.def.ts';

export default interface ControllerBuilder extends FieldsOf<typeof definition> {}

export default class ControllerBuilder extends Entity {
  constructor(props) {
    super(props);
  }

  async modulePath() {
    return loopar.makePath("apps", this.__APP__, "modules", this.module, "controllers");
  }
}