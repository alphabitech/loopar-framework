
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './email-template.def.ts';

/** The entity's fields, read by TypeScript from its definition (email-template.def.ts). */
export default interface EmailTemplate extends FieldsOf<typeof entityDefinition> {}

export default class EmailTemplate extends BaseDocument {
    constructor(props){
        super(props);
    }
}