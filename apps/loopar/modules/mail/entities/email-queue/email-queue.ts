
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './email-queue.def.ts';

export default interface EmailQueue extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], EmailQueue> {} }

export default class EmailQueue extends BaseDocument {
    constructor(props){
        super(props);
    }
}