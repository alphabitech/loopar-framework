'use strict';

import Builder from '../../../../../loopar/modules/core/entities/entity/entity.ts';
import { loopar, fileManage, listAppDashboards } from "loopar";
import type definition from './dashboard-builder.def.ts';

export default interface DashboardBuilder extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], DashboardBuilder> {} }

export default class DashboardBuilder extends Builder {
  constructor(props) {
    super(props);
  }

  /** A builder instance without name/module must never touch the filesystem. */
  #hasIdentity() {
    return !!(this.name && this.module);
  }

  async modulePath() {
    return loopar.makePath("apps", await this.targetApp(), "modules", this.module, "dashboards");
  }

  async save(options?) {
    if (!this.#hasIdentity()) {
      console.warn("[Dashboard Builder] save skipped: name and module are required.");
      return;
    }

    await super.save(options);

    if (loopar.utils.trueValue(this.is_home)) await this.#clearOtherHomes();
  }

  async makeViews() {
    if (!this.#hasIdentity()) return;
    return await super.makeViews();
  }

  /** One home per app: the page just marked home unmarks the others (row + file). */
  async #clearOtherHomes() {
    const app = await this.targetApp();

    for (const page of listAppDashboards(app)) {
      if (page.name === this.name || !loopar.utils.trueValue(page.is_home)) continue;

      const ref = loopar.getRef(page.name);
      if (!ref) continue;

      await loopar.db.setValue("Dashboard Builder", "is_home", 0, page.name);
      const cfg = fileManage.getConfigFile(page.name, ref.__ROOT__);
      if (cfg) await fileManage.setConfigFile(page.name, { ...cfg, is_home: 0 }, ref.__ROOT__);
    }
  }
}
