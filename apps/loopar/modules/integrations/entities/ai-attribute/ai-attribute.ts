
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './ai-attribute.def.ts';

export default interface AIAttribute extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AIAttribute> {} }

export default class AIAttribute extends BaseDocument {
    constructor(props){
        super(props);
    }
}