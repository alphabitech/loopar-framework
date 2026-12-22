'use strict';

import { BaseController, loopar, deskElementData } from 'loopar';
import { parseDocStructure } from 'loopar/core/document/tools';
import { translateStructure } from 'loopar/core/global/i18n';

export default class DashboardController extends BaseController {
  constructor(props) {
    super(props);
  }

  /**
   * Opening a dashboard shows it; `update` keeps the form with its designer.
   * With `?element=<node>`, the data of one of its elements: reading a card
   * needs the permission to open the dashboard, and what the card reads is
   * filtered again by the user's permissions on its entity.
   */
  async actionView() {
    const element = this.query?.element ?? this.data?.element;
    if (element) {
      const [row] = await loopar.db.getAll("Dashboard", ["name", "doc_structure"], { name: this.name });
      return await deskElementData(row?.doc_structure, String(element));
    }

    const document = await loopar.getDocument("Dashboard", this.name);
    const meta = await document.__meta__();
    const { doc_structure, ...data } = meta.data;
    const structure = await parseDocStructure(loopar.utils.JSONparse(doc_structure, []), true, "Dashboard");

    this.client = 'dashboard';
    return await this.render({
      ...meta,
      // It renders its own design, in the module it belongs to — not the entity's form.
      Entity: { ...meta.Entity, module: data.module || meta.Entity.module, doc_structure: JSON.stringify(translateStructure(structure)) },
      data,
    });
  }
}
