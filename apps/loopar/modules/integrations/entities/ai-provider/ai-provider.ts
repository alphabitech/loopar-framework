
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './ai-provider.def.ts';

/** The entity's fields, read by TypeScript from its definition (ai-provider.def.ts). */
export default interface AIProvider extends FieldsOf<typeof entityDefinition> {}

export default class AIProvider extends BaseDocument {
    constructor(props){
        super(props);
    }
}