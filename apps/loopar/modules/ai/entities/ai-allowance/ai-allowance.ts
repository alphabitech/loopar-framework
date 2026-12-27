import { BaseDocument } from 'loopar';
import type definition from './ai-allowance.def.ts';

export default interface AIAllowance extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AIAllowance> {} }

/** What each workspace used of the AI this control plane lends it: ai/ai-included.ts writes it. */
export default class AIAllowance extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
