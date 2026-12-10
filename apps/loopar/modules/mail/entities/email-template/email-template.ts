
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './email-template.def.ts';

export default interface EmailTemplate extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], EmailTemplate> {} }

export default class EmailTemplate extends BaseDocument {
    constructor(props){
        super(props);
    }
}