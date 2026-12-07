'use strict'

import BaseController from './base-controller.ts';
import { loopar } from "loopar";

export default class ReportController extends BaseController {
   /** Client entry: `report`. */
   client = "report";

   constructor(props) {
      super(props);

      this.action !== 'view' && this.redirect('view');
   }

  async actionView() {
    const document = await loopar.getDocument(this.document, this.name);
    return await this.render(document);
  }
}