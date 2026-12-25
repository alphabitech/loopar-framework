
'use strict';

import { SingleController, loopar } from 'loopar';

export default class AIController extends SingleController {
  constructor(props) {
    super(props);
  }

  async actionPrompt() {
    const ai = await loopar.getDocument("AI");
    // `current`: the design to change, when it is not a new one.
    const { prompt, document_type, current } = this.body || {};

    return await ai.prompt({ prompt, document_type, current });
  }
}
