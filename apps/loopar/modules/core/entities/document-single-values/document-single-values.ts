import { BaseDocument } from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './document-single-values.def.ts';

/** The entity's fields, read by TypeScript from its definition (document-single-values.def.ts). */
export default interface DocumentSingleValues extends FieldsOf<typeof entityDefinition> {}

export default class DocumentSingleValues extends BaseDocument {
   constructor(props) {
      super(props);
   }
}