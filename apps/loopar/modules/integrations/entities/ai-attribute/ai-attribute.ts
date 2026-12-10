
'use strict';

import {BaseDocument} from 'loopar';
import type definition from './ai-attribute.def.ts';

export default interface AIAttribute extends FieldsOf<typeof definition> {}

export default class AIAttribute extends BaseDocument {
    constructor(props){
        super(props);
    }
}