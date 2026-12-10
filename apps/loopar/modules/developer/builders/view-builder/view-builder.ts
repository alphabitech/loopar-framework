
'use strict';

import Builder from '../../../../../loopar/modules/core/entities/entity/entity.ts';
import { loopar } from "loopar";
import type definition from './view-builder.def.ts';

export default interface ViewBuilder extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], ViewBuilder> {} }

export default class ViewBuilder extends Builder {
  constructor(props) {
    super(props);
  }

  async modulePath() {
    return loopar.makePath("apps", this.__APP__, "modules", this.module, "views");
  }
}