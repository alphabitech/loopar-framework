'use strict'

import BaseController from './base-controller.ts';
import { loopar } from "loopar";

export default class FormController extends BaseController {
   constructor(props) {
      super(props);

      this.action !== 'update' && this.redirect('update');
   }

  /* async actionUpdate() {
    const document = await loopar.getDocument(this.document, this.name);
    return await this.render(document);
  } */
}