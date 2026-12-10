
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './contact-form1.def.ts';

/** The entity's fields, read by TypeScript from its definition (contact-form1.def.ts). */
export default interface ContactForm1 extends FieldsOf<typeof entityDefinition> {}

export default class ContactForm1 extends BaseDocument {
    constructor(props){
        super(props);
    }
}