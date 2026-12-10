
'use strict';

import {ContactFormBase} from 'loopar';
import type definition from './contact-form.def.ts';

export default interface ContactForm extends FieldsOf<typeof definition, ContactFormOwnFields> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], ContactForm> {} }

export default class ContactForm extends ContactFormBase {
    constructor(props){
        super(props);
    }
}