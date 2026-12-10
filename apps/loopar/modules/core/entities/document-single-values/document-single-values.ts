import { BaseDocument } from 'loopar';
import type definition from './document-single-values.def.ts';

export default interface DocumentSingleValues extends FieldsOf<typeof definition> {}

export default class DocumentSingleValues extends BaseDocument {
   constructor(props) {
      super(props);
   }
}