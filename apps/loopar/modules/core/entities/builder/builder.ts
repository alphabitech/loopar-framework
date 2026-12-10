
'use strict';
import Entity from "../entity/entity.ts";
import {fileManage, loopar} from "loopar";
import { Helpers } from "loopar";
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './builder.def.ts';

/** The entity's fields, read by TypeScript from its definition (builder.def.ts). */
export default interface BuilderFactory extends FieldsOf<typeof entityDefinition> {}

export default class BuilderFactory extends Entity {
  type = "Builder";

  constructor(props) {
    super(props);
  }

  async modulePath() {
    return loopar.makePath("apps",  await this.targetApp(), "modules", this.module, "builders");
  }

  async makeViews() {
    const documentPath = await this.documentPath();

    /*Entity Model*/
    await fileManage.makeClass(documentPath, this.name, {
      IMPORTS: {
        'Entity': '../../../../../loopar/modules/core/entities/entity/entity.ts',
      },
      EXTENDS: 'Entity',
      FIELDS: this.name,
    });
    /*Entity Model*/

    /*Entity Controller*/
    const extendController = "BaseController";
    await fileManage.makeClass(documentPath, `${this.name}Controller`, {
      IMPORTS: {
        [extendController]: 'loopar',
      },
      EXTENDS: extendController
    });
    /*Entity Controller*/

    // Client views are not generated: the document entry renders its default
    // (packages/loopar/src/loader.jsx).
  }
}