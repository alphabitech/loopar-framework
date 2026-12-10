'use strict';

import Builder from '../../../../../loopar/modules/core/entities/entity/entity.ts';
import { loopar, fileManage, listPrintFormats } from "loopar";
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './print-format-builder.def.ts';

/** The entity's fields, read by TypeScript from its definition (print-format-builder.def.ts). */
export default interface PrintFormatBuilder extends FieldsOf<typeof entityDefinition> {}

export default class PrintFormatBuilder extends Builder {
  constructor(props) {
    super(props);
  }

  /** A builder instance without name/module must never touch the filesystem. */
  #hasIdentity() {
    return !!(this.name && this.module);
  }

  async modulePath() {
    return loopar.makePath("apps", await this.targetApp(), "modules", this.module, "print-formats");
  }

  async save(options?) {
    if (!this.#hasIdentity()) {
      console.warn("[Print Format Builder] save skipped: name and module are required.");
      return;
    }

    const ref = this.for_entity && loopar.getRef(this.for_entity);
    if (!ref || ref.__TYPE__ !== "Entity") {
      loopar.throw(`Print Format ${this.name}: "${this.for_entity || ""}" is not an entity.`);
    }

    await super.save(options);

    if (loopar.utils.trueValue(this.is_default)) await this.#clearOtherDefaults();
  }

  async makeViews() {
    if (!this.#hasIdentity()) return;
    return await super.makeViews();
  }

  /** One default per entity: the format just marked default unmarks the others (row + file). */
  async #clearOtherDefaults() {
    for (const format of listPrintFormats(this.for_entity)) {
      if (format.name === this.name || !loopar.utils.trueValue(format.is_default)) continue;

      const ref = loopar.getRef(format.name);
      if (!ref) continue;

      await loopar.db.setValue("Print Format Builder", "is_default", 0, format.name);
      const cfg = fileManage.getConfigFile(format.name, ref.__ROOT__);
      if (cfg) await fileManage.setConfigFile(format.name, { ...cfg, is_default: 0 }, ref.__ROOT__);
    }
  }
}
