
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './ai-provider.def.ts';

export default interface AIProvider extends FieldsOf<typeof definition> {}

export default class AIProvider extends BaseDocument {
    constructor(props){
        super(props);
    }
}