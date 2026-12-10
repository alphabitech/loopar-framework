
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './reset-user.def.ts';

/** The entity's fields, read by TypeScript from its definition (reset-user.def.ts). */
export default interface ResetUser extends FieldsOf<typeof entityDefinition> {}

export default class ResetUser extends BaseDocument {
    constructor(props){
        super(props);
    }
}