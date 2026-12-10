
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './ai-provider.def.ts';

export default interface AIProvider extends FieldsOf<typeof definition> {}
declare global { interface LooparDocuments extends Record<(typeof definition)["name"], AIProvider> {} }

export default class AIProvider extends BaseDocument {
    constructor(props){
        super(props);
    }
}