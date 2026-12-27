import { BaseDocument } from 'loopar';
import type definition from './ai-conversation-document.def.ts';

export default interface AIConversationDocument extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AIConversationDocument> {} }

export default class AIConversationDocument extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
