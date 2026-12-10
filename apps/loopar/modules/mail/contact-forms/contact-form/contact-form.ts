
'use strict';

import {ContactFormBase} from 'loopar';
import type { FieldsOf, ContactFormOwnFields } from 'loopar/core/global/definition-types';
import type entityDefinition from './contact-form.def.ts';

/** The entity's fields, read by TypeScript from its definition (contact-form.def.ts). */
export default interface ContactForm extends FieldsOf<typeof entityDefinition, ContactFormOwnFields> {}

export default class ContactForm extends ContactFormBase {
    constructor(props){
        super(props);
    }
}