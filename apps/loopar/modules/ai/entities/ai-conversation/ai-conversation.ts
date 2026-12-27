import { BaseDocument } from 'loopar';
import type definition from './ai-conversation.def.ts';

export default interface AIConversation extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AIConversation> {} }

/** A conversation with the assistant: ai/conversations.ts writes it. */
export default class AIConversation extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
