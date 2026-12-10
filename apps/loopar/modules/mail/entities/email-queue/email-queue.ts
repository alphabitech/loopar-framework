
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './email-queue.def.ts';

/** The entity's fields, read by TypeScript from its definition (email-queue.def.ts). */
export default interface EmailQueue extends FieldsOf<typeof entityDefinition> {}

export default class EmailQueue extends BaseDocument {
    constructor(props){
        super(props);
    }
}