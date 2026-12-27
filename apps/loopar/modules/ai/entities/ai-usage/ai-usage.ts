import { BaseDocument } from 'loopar';
import type definition from './ai-usage.def.ts';

export default interface AIUsage extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AIUsage> {} }

export default class AIUsage extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
