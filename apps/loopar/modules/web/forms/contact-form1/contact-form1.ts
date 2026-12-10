
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './contact-form1.def.ts';

export default interface ContactForm1 extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], ContactForm1> {} }

export default class ContactForm1 extends BaseDocument {
    constructor(props){
        super(props);
    }
}