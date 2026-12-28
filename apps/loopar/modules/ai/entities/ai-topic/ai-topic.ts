import { BaseDocument, loopar, __ } from 'loopar';
import type definition from './ai-topic.def.ts';
import { topicsThere } from '../../agent-options.ts';

export default interface AITopic extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AITopic> {} }

const MAX_CONTENT = 20_000;

/** Something of this business the assistant should know, told to the model when it is needed (ai/topics.ts). */
export default class AITopic extends BaseDocument {
  constructor(props) {
    super(props);
  }

  async beforeSave() {
    const refuse = (message: string) => loopar.throw({ code: 400, message });
    if (String(this.content ?? '').length > MAX_CONTENT) refuse(__('It is too long: at most {0} characters. Make several, each about one thing.', [MAX_CONTENT]));
    if (!this.adds_to) {
      this.adds_to = null;
      if (!String(this.description ?? '').trim()) refuse(__('Say when it is needed: without that the assistant never asks for it.'));
      if ((await topicsThere()).some((t) => t.name === this.name)) refuse(__('There is a topic with that name already.'));
    } else if (this.__IS_NEW__ && !(await topicsThere()).some((t) => t.name === this.adds_to)) refuse(__('No installed app has that topic.'));
  }
}
