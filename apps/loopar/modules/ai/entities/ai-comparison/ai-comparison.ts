import { BaseDocument } from 'loopar';
import type definition from './ai-comparison.def.ts';

export default interface AIComparison extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AIComparison> {} }

/** The grades of some AI models at the same questions: ai/model-comparison.ts writes it. */
export default class AIComparison extends BaseDocument {
  constructor(props) {
    super(props);
  }
}
