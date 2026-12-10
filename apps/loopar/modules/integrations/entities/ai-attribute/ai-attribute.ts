
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './ai-attribute.def.ts';

/** The entity's fields, read by TypeScript from its definition (ai-attribute.def.ts). */
export default interface AIAttribute extends FieldsOf<typeof entityDefinition> {}

export default class AIAttribute extends BaseDocument {
    constructor(props){
        super(props);
    }
}