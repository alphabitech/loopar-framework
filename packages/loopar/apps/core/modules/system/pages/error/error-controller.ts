
'use strict';

import { SingleController } from 'loopar';

export default class ErrorController extends SingleController {
  // Set by the router when it renders an error page.
  declare code?: number;
  declare title?: string;
  declare description?: string;

  constructor(props) {
    super(props);
  }

  async actionView() {
    return await this.getError(this.code || 500, { title: this.title, message: this.description });
  }
}