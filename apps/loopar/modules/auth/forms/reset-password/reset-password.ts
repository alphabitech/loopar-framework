
'use strict';

import {BaseDocument} from 'loopar';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './reset-password.def.ts';

/** The entity's fields, read by TypeScript from its definition (reset-password.def.ts). */
export default interface ResetPassword extends FieldsOf<typeof entityDefinition> {}

export default class ResetPassword extends BaseDocument {
    constructor(props){
        super(props);
    }

}